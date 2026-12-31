import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync,mkdtempSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {loadScenario} from '../src/adapters/ui-state-adapter.js';
import {applyCommand} from '../src/adapters/ui-command-adapter.js';
import {resolveOrderedSiegePhase,planPersistentOrders} from '../src/engine/persistent-orders.js';
import {resolveMovementPhase} from '../src/engine/movement-resolver.js';
import {createDashboardServer} from '../server.js';
import {createSessionStore} from '../src/adapters/ui-persistence.js';

const swarmers=s=>s.units.filter(u=>u.typeId==='swarmer');
const issue=(ids,targetId)=>({action:'issue',faction:'host',unitIds:ids,verb:'assault-sector',targetId});
const orders=(s,ids,sector)=>applyCommand(s,issue(ids,sector));
const at=(s,id)=>s.units.find(u=>u.id===id).locationId;
const setup=()=>{const sc=loadScenario();return {sc,s:sc.state,cfg:sc.config,ids:swarmers(sc.state).map(u=>u.id)};};
const next=(s,cfg)=>resolveOrderedSiegePhase(s,cfg).state;
const sectorOf=(s,id)=>s.positions.find(p=>p.id===id)?.sectorId??s.hostNodes.find(n=>n.id===id)?.sectorId;
test('generic assault registration accepts six fortress sectors without mutation; invalid targets and unsupported units reject',()=>{
 const {s,ids}=setup(),before=structuredClone(s);
 for(const sector of ['east-wall','west-wall','gatehouse','residential','dawnstone','deep-barracks']){
  const n=orders(s,ids.slice(0,2),sector);
  assert.equal(n.standingOrders[0].targetId,sector);assert.equal(n.phase,0);assert.deepEqual(n.units,s.units);
 }
 for(const sector of ['HN','host-nexus','EWIP_1','missing',undefined])assert.throws(()=>orders(s,[ids[0]],sector));
 assert.throws(()=>orders(s,[s.units.find(u=>u.typeId==='harpy').id],'east-wall'));
 assert.deepEqual(s,before);
});
test('all four exterior fronts follow approach, climb, contact, then capture through mapped lanes',()=>{
 for(const [sector,prefix,lanes] of [['east-wall','EW',3],['west-wall','WW',3],['gatehouse','GH',4],['residential','RD',2]]){
  const {s,cfg,ids}=setup();let n=orders(s,ids.slice(0,9),sector);
  n=next(n,cfg);assert.equal(swarmers(n).filter(u=>u.locationId.endsWith('_APP')).length,3);
  assert.ok(swarmers(n).filter(u=>u.locationId!=='HN').every(u=>sectorOf(n,u.locationId)===sector));
  n=next(n,cfg);assert.equal(swarmers(n).filter(u=>u.locationId.endsWith('_CLM')).length,3);
  n=next(n,cfg);assert.ok(swarmers(n).some(u=>new RegExp('^'+prefix+'OP_\\d+$').test(u.locationId)));
  assert.equal(n.positions.filter(p=>p.sectorId===sector&&p.controller==='host').length,0);
  for(let i=0;i<4;i++)n=next(n,cfg);
  assert.equal(n.positions.filter(p=>p.sectorId===sector&&p.zone==='outer'&&p.controller==='host').length,lanes);
  for(const p of n.positions.filter(p=>p.sectorId===sector&&['outer','inner'].includes(p.zone)))
   assert.ok(swarmers(n).filter(u=>u.locationId===p.id).length<=3);
  if(['east-wall','west-wall'].includes(sector))assert.ok(n.positions.some(p=>p.sectorId===sector&&p.zone==='inner'&&p.controller==='host'));
  else {assert.ok(Object.values(n.commandBlockages).some(b=>b.reason==='local-access-unmapped'));assert.ok(!swarmers(n).some(u=>u.locationId.startsWith(prefix+'IP_')));}
 }
});
test('distinct assignments share global nexus budget, maintain separate fronts and honor replacement',()=>{
 const {s,cfg,ids}=setup();let n=orders(s,ids.slice(0,6),'east-wall');n=orders(n,ids.slice(6,12),'west-wall');
 for(let i=0;i<4;i++){
  const before=structuredClone(n),p=planPersistentOrders(n,cfg);
  assert.deepEqual(n,before);assert.doesNotThrow(()=>resolveMovementPhase(n,p.orders,cfg));
  assert.ok(p.orders.filter(o=>at(n,o.unitId)==='HN').length<=3);
  n=next(n,cfg);
 }
 for(const id of ids.slice(0,12))assert.equal(sectorOf(n,at(n,id)),ids.slice(0,6).includes(id)?'east-wall':'west-wall');
 n=orders(n,[ids[0]],'residential');
 assert.equal(n.standingOrders.find(o=>o.unitIds.includes(ids[0])).targetId,'residential');
 assert.equal(n.standingOrders.find(o=>o.unitIds.includes(ids[1])).targetId,'east-wall');
});
test('retarget an approaching or climbing company through physical reverse edges',()=>{
 const {s,cfg,ids}=setup(),id=ids[0];let n=orders(s,[id],'east-wall');n=next(n,cfg);n=next(n,cfg);
 assert.equal(at(n,id),'EWOP_1_CLM');
 n=orders(n,[id],'west-wall');n=next(n,cfg);assert.equal(at(n,id),'EWOP_1_APP');
 n=next(n,cfg);assert.equal(at(n,id),'HN');
 n=next(n,cfg);assert.equal(at(n,id),'WWOP_1_APP');
});
test('Dawnstone and Deep Barracks cannot be attacked from exterior nexus; interior macro arrival fights actual defenders',()=>{
 for(const target of ['dawnstone','deep-barracks']){
  const {s,cfg,ids}=setup(),id=ids[0],n=orders(s,[id],target);
  const p=planPersistentOrders(n,cfg);assert.equal(p.orders.length,0);assert.equal(p.blocked[0].reason,'no-exterior-access');
  const u=s.units.find(u=>u.id===id);u.locationId='EWIP_1';
  // Fully secured source sector to avoid assumptions about macro exit condition.
  for(const pos of s.positions.filter(p=>p.sectorId==='east-wall'&&p.countsForSectorCondition))pos.controller='host';
  if(target==='dawnstone'){
   for(const [i,defender] of s.units.filter(u=>u.typeId==='men-at-arms').slice(0,5).entries())defender.locationId='DSP_'+(i+1);
  }
  let interior=orders(s,[id],target),r=resolveOrderedSiegePhase(interior,cfg);
  assert.equal(at(r.state,id),'EN_ROUTE:'+id);assert.equal(r.state.pendingOrders.length,1);
  r=resolveOrderedSiegePhase(r.state,cfg);assert.equal(sectorOf(r.state,at(r.state,id)),target);
  assert.ok(r.discovered.melee.some(e=>e.sectorId===target&&e.host.includes(id)&&e.coalition.length));
 }
});
test('Dawnstone contact does not capture; unopposed defensive position requires commitment',()=>{
 const {s,cfg,ids}=setup(),u=s.units.find(u=>u.id===ids[0]);u.locationId='DSP_1';
 const n=orders(s,[u.id],'dawnstone'),p=planPersistentOrders(n,cfg);
 assert.deepEqual(p.orders,[{kind:'host-capture',unitId:u.id,to:'DSP_1'}]);
 const r=next(n,cfg);assert.equal(r.positions.find(p=>p.id==='DSP_1').controller,'host');
 assert.equal(n.positions.find(p=>p.id==='DSP_1').controller,'coalition');
});
test('generic assignment persists across checkpoint restart with legacy order intact',t=>{
 const {sc,s,ids}=setup(),dir=mkdtempSync(join(tmpdir(),'hud-03a-'));t.after(()=>rmSync(dir,{recursive:true,force:true}));
 sc.state=orders(s,ids.slice(0,3),'gatehouse');
 sc.state=applyCommand(sc.state,{action:'issue',faction:'host',unitIds:[ids[4]],verb:'assault-east-wall'});
 const store=createSessionStore(dir,sc);store.checkpoint(sc);
 const re=loadScenario(),restored=createSessionStore(dir,re).recover().session;
 assert.deepEqual(restored.state.standingOrders.map(o=>[o.verb,o.targetId]),[['assault-sector','gatehouse'],['assault-east-wall','east-wall']]);
 assert.deepEqual(planPersistentOrders(restored.state,re.config),planPersistentOrders(sc.state,sc.config));
});
test('actual dashboard offers target dropdown, submits West Wall intent and shows sector name',async()=>{
 const {sc,ids}=setup(),server=createDashboardServer(sc);
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const base='http://127.0.0.1:'+server.address().port,nodes=new Map(),handlers=new Map();
 const el=id=>{if(!nodes.has(id))nodes.set(id,{id,value:'',checked:false,textContent:'',innerHTML:'',scrollTop:0,disabled:false,open:false,querySelectorAll:()=>[],addEventListener(){},showModal(){this.open=true},close(){this.open=false}});return nodes.get(id)};
 try{
  await vm.runInNewContext(readFileSync(new URL('../ui/app.js',import.meta.url),'utf8'),{document:{getElementById:el,addEventListener:(k,v)=>{if(!handlers.has(k))handlers.set(k,[]);handlers.get(k).push(v);}},console,fetch:(path,opts)=>fetch(base+path,opts),sessionStorage:{getItem(){return null},setItem(){}},location:{reload(){}}});
  handlers.get('click').forEach(fn=>fn({target:{closest:sel=>sel.includes('[data-unit]')?{dataset:{unit:ids[0]}}:null}}));
  el('issue').onclick();assert.match(el('modalBody').innerHTML,/assault-sector/);
  el('verb').value='assault-sector';el('verb').onchange();
  for(const sector of ['east-wall','west-wall','gatehouse','residential','dawnstone','deep-barracks'])assert.ok(el('targetFields').innerHTML.includes('value="'+sector+'"'));
  el('target').value='west-wall';el('commandForm').onsubmit({preventDefault(){}});
  for(let i=0;i<100&&!sc.state.standingOrders?.length;i++)await new Promise(r=>setTimeout(r,5));
  assert.equal(sc.state.standingOrders[0].targetId,'west-wall');assert.equal(sc.state.phase,0);
  for(let i=0;i<100&&!el('hostOrders').innerHTML.includes('West Wall');i++)await new Promise(r=>setTimeout(r,5));
  assert.match(el('hostOrders').innerHTML,/Assault · West Wall/);
 }finally{await new Promise(r=>server.close(r));}
});

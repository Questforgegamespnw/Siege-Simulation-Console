import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync,mkdtempSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {loadScenario,projectState} from '../src/adapters/ui-state-adapter.js';
import {applyCommand} from '../src/adapters/ui-command-adapter.js';
import {resolveOrderedSiegePhase,planPersistentOrders} from '../src/engine/persistent-orders.js';
import {resolveDashboardPhase} from '../src/adapters/ui-phase-adapter.js';
import {resolveMovementPhase} from '../src/engine/movement-resolver.js';
import {createDashboardServer} from '../server.js';
import {createSessionStore} from '../src/adapters/ui-persistence.js';

const archers=['CO_ARC_01','CO_ARC_02','CO_ARC_03','CO_ARC_04','CO_ARC_05'];
const command=(faction,unitIds,verb,targetId,deploymentMode)=>({action:'issue',faction,unitIds,verb,targetId,deploymentMode});
const formation=(s,ids,anchor)=>applyCommand(s,command('coalition',ids,'reinforce',anchor,'formation'));
const byId=(s,id)=>s.units.find(u=>u.id===id);
const step=(s,cfg)=>resolveOrderedSiegePhase(s,cfg).state;
const phase=(sc)=>{const r=resolveDashboardPhase(sc);Object.assign(sc,{state:r.next,lastPhase:r.report,eventFeed:r.view.eventFeed});return r;};
const slots=s=>s.standingOrders.find(o=>o.deploymentMode==='formation').formationTargets;
test('three Archers deploy from DB in one batch to distinct outer slots without detours or overbooking muster',()=>{
 const sc=loadScenario(),cfg=sc.config,initial=sc.state;
 let s=formation(initial,archers.slice(0,3),'EWOP_2');assert.equal(s.phase,0);assert.deepEqual(s.units,initial.units);
 const before=structuredClone(s),plan=planPersistentOrders(s,cfg);assert.deepEqual(s,before);
 assert.deepEqual(plan.formationTargets[s.standingOrders[0].id],{CO_ARC_01:'EWOP_2',CO_ARC_02:'EWOP_1',CO_ARC_03:'EWOP_3'});
 for(let i=0;i<5;i++){
  s=step(s,cfg);
  assert.ok(s.pendingOrders.every(p=>p.to==='EWMP'));
  assert.ok(s.units.filter(u=>u.faction==='coalition'&&u.locationId==='EWMP').length<=2);
 }
 assert.equal(s.standingOrders.length,1);
 assert.equal(s.standingOrders[0].status,'fulfilled');
 assert.deepEqual(archers.slice(0,3).map(id=>byId(s,id).locationId),['EWOP_2','EWOP_1','EWOP_3']);
});
test('overflow waits and stages one at muster; newly vacant slot gets reserved without moving completed companies',()=>{
 const {state,config}=loadScenario();let s=formation(state,archers,'EWOP_2');
 for(let i=0;i<8;i++)s=step(s,config);
 assert.equal(s.standingOrders[0].status,'active');assert.equal(Object.keys(slots(s)).length,3);
 assert.equal(byId(s,archers[3]).locationId,'EWMP');assert.equal(byId(s,archers[4]).locationId,'DB');
 s=applyCommand(s,command('coalition',[archers[0]],'withdraw','EWMP'));
 // Explicit withdrawal may enter the remaining muster slot. No automatic move of the other two.
 s=step(s,config);assert.equal(byId(s,archers[0]).locationId,'EWMP');
 s=step(s,config);assert.equal(slots(s)[archers[3]],'EWOP_2');
 assert.equal(byId(s,archers[1]).locationId,'EWOP_1');assert.equal(byId(s,archers[2]).locationId,'EWOP_3');
 assert.equal(byId(s,archers[3]).locationId,'EWOP_2');
});
test('formation avoids held occupied, hostile and contested nodes, and never spills into another line',()=>{
 const {state,config}=loadScenario(),holder=byId(state,'CO_MAA_01');
 holder.locationId='EWOP_2';state.positions.find(p=>p.id==='EWOP_1').controller='host';
 byId(state,'HO_SWM_01').locationId='EWOP_1';
 let s=applyCommand(state,command('coalition',[holder.id],'hold-position'));
 s=formation(s,archers.slice(0,3),'EWOP_2');
 const plan=planPersistentOrders(s,config),order=s.standingOrders.find(o=>o.deploymentMode==='formation');
 assert.deepEqual(plan.formationTargets[order.id],{CO_ARC_01:'EWOP_3'});
 assert.equal(plan.blocked.filter(b=>b.reason==='formation-line-full').length,2);
 s=step(s,config);assert.equal(byId(s,holder.id).locationId,'EWOP_2');
});
test('two formation batches reserve disjoint slots; individual override prunes only the chosen assignment',()=>{
 const {state,config}=loadScenario();let s=formation(state,archers.slice(0,2),'EWOP_2');
 s=formation(s,archers.slice(2,4),'EWOP_2');s=step(s,config);
 const maps=s.standingOrders.map(o=>o.formationTargets),assigned=maps.flatMap(m=>Object.values(m));
 assert.equal(new Set(assigned).size,3);assert.equal(assigned.length,3);
 const former=s.standingOrders.find(o=>o.unitIds.includes(archers[2]));
 s=applyCommand(s,command('coalition',[archers[2]],'hold-position'));
 assert.equal(s.standingOrders.find(o=>o.id===former.id).unitIds.length,1);
 assert.equal(s.standingOrders.find(o=>o.id===former.id).formationTargets[archers[2]],undefined);
});
test('exact destination keeps older semantics; exact order cannot steal existing formation reservation',()=>{
 const {state,config}=loadScenario();let s=formation(state,archers.slice(0,2),'EWOP_2');
 s=step(s,config);
 const exact=byId(s,'CO_MAA_01');exact.locationId='EWIP_1';
 s=applyCommand(s,command('coalition',[exact.id],'reinforce','EWOP_2'));
 const p=planPersistentOrders(s,config);assert.ok(p.blocked.some(b=>b.unitId===exact.id&&b.reason==='formation-slot-reserved'));
 assert.equal(s.standingOrders.find(o=>o.unitIds.includes(exact.id)).targetId,'EWOP_2');
 for(let i=0;i<4;i++)s=step(s,config);
 assert.equal(byId(s,archers[0]).locationId,'EWOP_2');assert.equal(byId(s,exact.id).locationId,'EWIP_1');
});
test('all actual roster types have an ordinary non-hold command; special actions are not exposed',()=>{
 const sc=loadScenario(),view=projectState(sc.state,sc.unitTypes,sc.config.controlRules);
 for(const u of view.units)assert.ok(u.availableOrders.some(v=>v!=='hold-position'),u.typeId);
 for(const type of ['swarmer','wraith','black-knight','chevron-commander'])
  assert.ok(view.units.find(u=>u.typeId===type).availableOrders.includes('assault-sector'));
 for(const type of ['harpy','dragon','shroud-archer']){
  const u=view.units.find(u=>u.typeId===type);
  assert.ok(u.availableOrders.includes('deploy-sector'));assert.ok(!u.availableOrders.includes('assault-sector'));
  assert.throws(()=>applyCommand(sc.state,command('host',[u.id],'assault-sector','east-wall')));
 }
});
test('ground roster assaults together; archetype single entities do not consume conventional frontage',()=>{
 const {state,config}=loadScenario(),ids=['HO_SWM_01','HO_SWM_02','HO_SWM_03','HO_BKN_01','HO_WRA_01','HO_CHV_01'];
 let s=applyCommand(state,command('host',ids,'assault-sector','east-wall'));
 for(let i=0;i<5;i++)s=step(s,config);
 assert.ok(ids.every(id=>byId(s,id).locationId!=='HN'));assert.ok(ids.every(id=>byId(s,id).locationId.startsWith('EW')));
 const start=loadScenario().state;
 for(const id of ids.slice(0,3))byId(start,id).locationId='EWOP_1_CLM';
 byId(start,'HO_BKN_01').locationId='EWOP_1_APP';byId(start,'HO_WRA_01').locationId='EWOP_1_APP';
 assert.doesNotThrow(()=>resolveMovementPhase(start,[{kind:'host-step',unitId:'HO_BKN_01',to:'EWOP_1_CLM'}],config));
 assert.throws(()=>resolveMovementPhase(start,[{kind:'host-step',unitId:'HO_WRA_01',to:'EWOP_1_CLM'}],config),/frontage/);
});
test('Harpy and Shroud Archer stage under actual exterior fire; dragon waits for unresolved AR without crashing',()=>{
 const {state,config}=loadScenario();
 byId(state,'CO_ARC_01').locationId='EWOP_1';
 let s=applyCommand(state,command('host',['HO_HAR_01','HO_SHA_01','HO_DRG_01'],'deploy-sector','east-wall'));
 const r=resolveOrderedSiegePhase(s,config);s=r.state;
 for(const id of ['HO_HAR_01','HO_SHA_01'])assert.ok(byId(s,id).locationId.endsWith('_APP'));
 assert.equal(byId(s,'HO_DRG_01').locationId,'HN');assert.ok(r.commandPlan.blocked.some(b=>b.unitId==='HO_DRG_01'&&b.reason==='combat-profile-incomplete'));
 assert.ok(r.exterior.some(e=>e.targetIds.includes('HO_SHA_01')&&e.exposedMass===25.5));
 s=step(s,config);assert.ok(byId(s,'HO_HAR_01').locationId.endsWith('_APP'));
 s=applyCommand(s,command('host',['HO_HAR_01','HO_SHA_01'],'return-nexus'));
 s=step(s,config);assert.equal(byId(s,'HO_HAR_01').locationId,'HN');assert.equal(byId(s,'HO_SHA_01').locationId,'HN');
});
test('brazier support can deploy to occupied friendly position without consuming regular capacity',()=>{
 const {state,config}=loadScenario();byId(state,'CO_MAA_01').locationId='EWOP_1';byId(state,'CO_BRZ_01').locationId='EWIP_1';
 const s=applyCommand(state,command('coalition',['CO_BRZ_01'],'reinforce','EWOP_1'));
 const n=step(s,config);assert.equal(byId(n,'CO_MAA_01').locationId,'EWOP_1');assert.equal(byId(n,'CO_BRZ_01').locationId,'EWOP_1');
 assert.throws(()=>formation(state,['CO_BRZ_01'],'EWOP_1'),/regular companies/);
});
test('formation reservations round-trip through session checkpoint; explicitly compatible old CP fingerprint restores',t=>{
 const dir=mkdtempSync(join(tmpdir(),'hud-03b-'));t.after(()=>rmSync(dir,{recursive:true,force:true}));
 const old=loadScenario();old.config.hostTypes.unitTypes.find(x=>x.id==='shroud-archer').baseCP=null;old.unitTypes.find(x=>x.id==='shroud-archer').baseCP=null;
 const prior=createSessionStore(dir,old);prior.checkpoint(old);
 const sc=loadScenario(),store=createSessionStore(dir,sc);Object.assign(sc,store.recover().session);
 assert.equal(sc.state.phase,0);assert.equal(sc.unitTypes.find(x=>x.id==='shroud-archer').baseCP,15);
 sc.state=formation(sc.state,archers.slice(0,3),'EWOP_2');phase(sc);store.checkpoint(sc);
 const restored=loadScenario();Object.assign(restored,createSessionStore(dir,restored).recover().session);
 assert.deepEqual(restored.state.standingOrders,sc.state.standingOrders);
 assert.deepEqual(planPersistentOrders(restored.state,restored.config),planPersistentOrders(sc.state,sc.config));
});
test('dashboard batch dropdown uses formation and submits live assignment',async()=>{
 const sc=loadScenario(),server=createDashboardServer(sc);await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const base='http://127.0.0.1:'+server.address().port,nodes=new Map(),handlers=new Map();
 const el=id=>{if(!nodes.has(id))nodes.set(id,{id,value:'',checked:false,textContent:'',innerHTML:'',scrollTop:0,disabled:false,open:false,querySelectorAll:()=>[],addEventListener(){},showModal(){this.open=true},close(){this.open=false}});return nodes.get(id)};
 try{
  await vm.runInNewContext(readFileSync(new URL('../ui/app.js',import.meta.url),'utf8'),{document:{getElementById:el,addEventListener:(k,v)=>{if(!handlers.has(k))handlers.set(k,[]);handlers.get(k).push(v);}},console,fetch:(path,opts)=>fetch(base+path,opts),sessionStorage:{getItem(){return null},setItem(){}},location:{reload(){}}});
  handlers.get('click').forEach(fn=>fn({target:{closest:sel=>sel.includes('[data-group]')?{dataset:{group:archers.slice(0,3).join(',')}}:null}}));
  el('issue').onclick();el('verb').value='reinforce';el('verb').onchange();
  assert.match(el('targetFields').innerHTML,/value="formation" selected/);
  el('deploymentMode').value='formation';el('deploymentMode').onchange();
  assert.doesNotMatch(el('target').innerHTML,/value="EWMP"/);
  el('target').value='EWOP_2';el('commandForm').onsubmit({preventDefault(){}});
  for(let i=0;i<100&&!sc.state.standingOrders?.length;i++)await new Promise(r=>setTimeout(r,5));
  assert.equal(sc.state.standingOrders[0].deploymentMode,'formation');assert.equal(sc.state.phase,0);
  for(let i=0;i<100&&!el('coalitionOrders').innerHTML.includes('Fill defensive line');i++)await new Promise(r=>setTimeout(r,5));
  assert.match(el('coalitionOrders').innerHTML,/Fill defensive line/);
 }finally{await new Promise(r=>server.close(r));}
});

test('return to Nexus uses secured local exits and real reverse approach edges, not teleportation',()=>{
 const {state,config}=loadScenario(),id='HO_BKN_01';byId(state,id).locationId='EWIP_1';
 state.positions.find(p=>p.id==='EWIP_1').controller='host';state.positions.find(p=>p.id==='EWOP_1').controller='host';
 let s=applyCommand(state,command('host',[id],'return-nexus'));
 for(const expected of ['EWOP_1','EWOP_1_CLM','EWOP_1_APP','HN']){
  s=step(s,config);assert.equal(byId(s,id).locationId,expected);
 }
 assert.equal(s.standingOrders[0].status,'fulfilled');
});

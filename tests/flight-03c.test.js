import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {loadScenario,projectState} from '../src/adapters/ui-state-adapter.js';
import {applyCommand} from '../src/adapters/ui-command-adapter.js';
import {resolveDashboardPhase} from '../src/adapters/ui-phase-adapter.js';
import {resolveOrderedSiegePhase} from '../src/engine/persistent-orders.js';
import {resolveMovementPhase} from '../src/engine/movement-resolver.js';
import {resolveBattlefieldCombat} from '../src/engine/battlefield-combat.js';
import {positionState} from '../src/lib/position-state.js';
import {createSessionStore} from '../src/adapters/ui-persistence.js';
const H='HO_HAR_01', D='HO_DRG_01', A='CO_ARC_01';
const byId=(s,id)=>s.units.find(u=>u.id===id);
const order=(s,verb,targetId,unitIds=[H])=>applyCommand(s,{action:'issue',faction:'host',unitIds,verb,targetId});
const step=(s,c)=>resolveOrderedSiegePhase(s,c);
const advance=sc=>{const r=resolveDashboardPhase(sc);Object.assign(sc,{state:r.next,lastPhase:r.report,eventFeed:r.view.eventFeed});return r;};
test('fly-to is persistent: takeoff, then one phase to any surface anchor; flying leaves physical control untouched',()=>{
 const {state,config}=loadScenario();
 let s=order(state,'fly-to','DSP_1');
 s=step(s,config).state;assert.equal(byId(s,H).locationId,'AIR:HN');assert.equal(s.standingOrders[0].status,'active');
 s=step(s,config).state;assert.equal(byId(s,H).locationId,'AIR:DSP_1');assert.equal(s.standingOrders[0].status,'fulfilled');
 assert.equal(positionState(s,'DSP_1').owner,'coalition');assert.ok(!positionState(s,'DSP_1').occupants.some(u=>u.id===H));
 s=order(s,'fly-to','WWIP_3');s=step(s,config).state;assert.equal(byId(s,H).locationId,'AIR:WWIP_3');
 assert.throws(()=>order(s,'fly-to','DB'),/surface flight target/);
 assert.throws(()=>order(s,'capture-ground'),/landed/);
 assert.throws(()=>resolveMovementPhase(s,[{kind:'host-capture',unitId:H,to:'WWIP_3'}],config),/must land/);
});
test('air combat joins existing sector ratio, retains 100% Harpy CP, and engages archer at 60% without physical contest',()=>{
 const {state,config}=loadScenario();
 byId(state,A).locationId='EWIP_1';byId(state,H).locationId='AIR:EWIP_1';
 byId(state,'HO_SWM_01').locationId='EWOP_1';byId(state,'CO_MAA_01').locationId='EWOP_1';
 const r=resolveBattlefieldCombat(state,config);
 assert.equal(r.melee.length,1);assert.equal(r.melee[0].hostCP,60);assert.equal(r.melee[0].coalitionCP,210);
 assert.deepEqual(r.discovered.melee[0].airborneHostIds,[H]);
 assert.equal(r.discovered.melee[0].modes[A],'archer-melee');
 assert.equal(positionState(r.state,'EWIP_1').contested,false);
 assert.equal(r.melee[0].changes.filter(c=>c.unitId===H).length,1);
 byId(state,H).locationId='EWIP_1';
 const grounded=resolveBattlefieldCombat(state,config);
 assert.equal(grounded.melee[0].hostCP,55.5);assert.equal(positionState(grounded.state,'EWIP_1').contested,true);
});
test('air contact preempts exterior ranged fire; no double attrition',()=>{
 const {state,config}=loadScenario();
 byId(state,A).locationId='EWOP_1';byId(state,H).locationId='AIR:EWOP_1';byId(state,'HO_SWM_01').locationId='EWOP_1_APP';
 const r=resolveBattlefieldCombat(state,config);
 assert.equal(r.exterior.length,0);assert.equal(r.melee.length,1);assert.equal(r.melee[0].hostCP,15);
 assert.equal(r.state.units.find(u=>u.id==='HO_SWM_01').cohesion,100);
});
test('landing takes one phase, respects frontage, and capture requires an additional action',()=>{
 const {state,config}=loadScenario();
 byId(state,H).locationId='AIR:RDIP_1';
 for(let i=1;i<=3;i++)byId(state,'HO_SWM_0'+i).locationId='RDIP_1';
 let s=order(state,'land');let r=step(s,config);s=r.state;
 assert.equal(byId(s,H).locationId,'AIR:RDIP_1');assert.equal(r.commandPlan.blocked[0].reason,'frontage-full');
 byId(s,'HO_SWM_03').locationId='HN';
 s=step(s,config).state;assert.equal(byId(s,H).locationId,'RDIP_1');assert.equal(positionState(s,'RDIP_1').owner,'coalition');
 s=order(s,'capture-ground');s=step(s,config).state;assert.equal(positionState(s,'RDIP_1').owner,'host');
 assert.equal(s.standingOrders[0].status,'fulfilled');
});
test('landing on an effective defender establishes contact, but not ownership',()=>{
 const {state,config}=loadScenario();
 byId(state,H).locationId='AIR:EWIP_1';byId(state,A).locationId='EWIP_1';
 let s=step(order(state,'land'),config).state;
 assert.equal(positionState(s,'EWIP_1').contested,true);assert.equal(positionState(s,'EWIP_1').owner,'coalition');
 s=order(s,'capture-ground');const r=step(s,config);assert.equal(positionState(r.state,'EWIP_1').owner,'coalition');assert.ok(r.commandPlan.blocked.length);
});
test('flight actions reject non-fliers, unsupported targets and incomplete dragon profile',()=>{
 const {state,config}=loadScenario();
 assert.throws(()=>order(state,'fly-to','EWIP_1',['HO_SWM_01']),/flying units/);
 assert.throws(()=>order(state,'fly-to','EWMP'),/surface flight target/);
 const r=step(order(state,'fly-to','EWIP_1',[D]),config);
 assert.equal(byId(r.state,D).locationId,'HN');assert.equal(r.commandPlan.blocked[0].reason,'combat-profile-incomplete');
 // Test capability with an explicitly supplied fixture AR only, not a production value.
 const fixture=structuredClone(config);fixture.hostTypes.unitTypes.find(t=>t.id==='dragon').baseAR=0.5;
 let s=step(order(state,'fly-to','EWIP_1',[D]),fixture).state;
 s=step(s,fixture).state;assert.equal(byId(s,D).locationId,'AIR:EWIP_1');
});
test('dashboard flight projection, event and narration are truthful and air state persists through restore',t=>{
 const sc=loadScenario(),dir=mkdtempSync(join(tmpdir(),'hud-air-'));t.after(()=>rmSync(dir,{recursive:true,force:true}));
 const store=createSessionStore(dir,sc);byId(sc.state,A).locationId='EWIP_1';sc.state=order(sc.state,'fly-to','EWIP_1');
 advance(sc);const r=advance(sc),view=r.view,p=view.positions.find(p=>p.id==='EWIP_1');
 assert.ok(p.airborneUnitIds.includes(H));assert.ok(!p.occupantUnitIds.includes(H));assert.ok(!p.contested);
 assert.equal(byId(view,H).flightState,'flying');assert.ok(byId(view,H).availableOrders.includes('land'));
 assert.ok(view.lastPhase.feed.some(e=>e.kind==='air-fly'&&e.sectorIds.includes('east-wall')));
 assert.ok(view.lastPhase.briefing.entries.some(e=>e.templateId==='air-engagement'));
 store.checkpoint(sc);const restored=store.recover().session;assert.equal(byId(restored.state,H).locationId,'AIR:EWIP_1');assert.equal(restored.state.phase,2);
});
test('v0.3B checkpoint fingerprint remains compatible with the new grounded modifier',t=>{
 const dir=mkdtempSync(join(tmpdir(),'hud-air-old-'));t.after(()=>rmSync(dir,{recursive:true,force:true}));
 const sc=loadScenario(),old=structuredClone(sc);delete old.config.modifierRules.groundedHarpyCPMultiplier;
 createSessionStore(dir,old).checkpoint(old);
 const recovered=createSessionStore(dir,sc).recover().session;
 assert.equal(recovered.state.phase,0);assert.equal(byId(recovered.state,H).locationId,'HN');
});

test('live dashboard presents and submits the flight order, then renders separate airborne stack',async()=>{
 const {createDashboardServer}=await import('../server.js');
 const {readFileSync}=await import('node:fs');
 const vm=await import('node:vm');
 const sc=loadScenario(),server=createDashboardServer(sc);await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const base='http://127.0.0.1:'+server.address().port,nodes=new Map(),handlers=new Map();
 const el=id=>{if(!nodes.has(id))nodes.set(id,{id,value:'',checked:false,textContent:'',innerHTML:'',scrollTop:0,disabled:false,open:false,querySelectorAll:()=>[],addEventListener(){},showModal(){this.open=true},close(){this.open=false}});return nodes.get(id)};
 try{
  await vm.runInNewContext(readFileSync(new URL('../ui/app.js',import.meta.url),'utf8'),{document:{getElementById:el,addEventListener:(k,v)=>{if(!handlers.has(k))handlers.set(k,[]);handlers.get(k).push(v);}},console,fetch:(path,opts)=>fetch(base+path,opts),sessionStorage:{getItem(){return null},setItem(){}},location:{reload(){}}});
  handlers.get('click').forEach(fn=>fn({target:{closest:sel=>sel.includes('[data-group]')?{dataset:{group:H}}:null}}));
  el('issue').onclick();assert.match(el('modalBody').innerHTML,/Fly \/ harass/);
  el('verb').value='fly-to';el('verb').onchange();
  assert.match(el('targetFields').innerHTML,/value="EWIP_1"/);assert.doesNotMatch(el('targetFields').innerHTML,/value="DB"/);
  el('target').value='EWIP_1';el('commandForm').onsubmit({preventDefault(){}});
  for(let i=0;i<100&&!el('hostOrders').innerHTML.includes('Fly / harass');i++)await new Promise(r=>setTimeout(r,5));
  assert.equal(sc.state.standingOrders[0].targetId,'EWIP_1');
  for(let i=0;i<2;i++){
   el('resolve').onclick();await el('confirmResolve').onclick();
  }
  assert.equal(byId(sc.state,H).locationId,'AIR:EWIP_1');
  assert.match(el('board').innerHTML,/Airborne · not ground occupants/);
  assert.match(el('board').innerHTML,/Flying/);
 }finally{await new Promise(r=>server.close(r));}
});

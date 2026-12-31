import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {loadScenario,projectState} from '../src/adapters/ui-state-adapter.js';
import {applyCommand} from '../src/adapters/ui-command-adapter.js';
import {resolveOrderedSiegePhase} from '../src/engine/persistent-orders.js';
import {resolveSiegePhase} from '../src/engine/phase-resolver.js';
import {resolveMovementPhase} from '../src/engine/movement-resolver.js';
import {resolveDashboardPhase} from '../src/adapters/ui-phase-adapter.js';
import {createSessionStore} from '../src/adapters/ui-persistence.js';
import {createDashboardServer} from '../server.js';
const B='HO_BAL_01',B2='HO_BAL_02',K='HO_BKN_01',A='CO_ARC_01',M='CO_MAA_01',S='HO_SWM_01',P='EWOP_1';
const u=(s,id)=>s.units.find(x=>x.id===id);
const order=(s,ids,verb,targetId)=>applyCommand(s,{action:'issue',faction:'host',unitIds:ids,verb,targetId});
const set=(s,ids,loc)=>ids.forEach(id=>u(s,id).locationId=loc);
const setup=()=>{const sc=loadScenario();set(sc.state,[B,B2,K,S],'EWOP_1_APP');set(sc.state,[A],P);return sc;};
test('four batteries at Nexus, five engines per battery; ordinary staging succeeds, no auto attack profile',()=>{
 const {state,config,unitTypes}=loadScenario();
 const batteries=projectState(state,unitTypes).units.filter(x=>x.typeId==='shroud-ballista');
 assert.equal(batteries.length,4);assert.ok(batteries.every(x=>x.nominalSize===5&&x.baseCP===null&&x.conditionMode==='gm-only'));
 const r=resolveOrderedSiegePhase(order(state,[B],'deploy-sector','east-wall'),config);
 assert.match(u(r.state,B).locationId,/EWOP_\d_APP/);
 assert.throws(()=>order(state,[B],'assault-sector','east-wall'),/ordinary ground assault/);
});
test('barrage is 20% nonstacking ranged penalty, no direct damage, no automatic battery attrition',()=>{
 let {state,config}=setup();const r=resolveSiegePhase(state,[B,B2].map(unitId=>({kind:'ballista-barrage',unitId,to:P})),config);
 assert.equal(r.exterior[0].rangedCP,80);assert.equal(r.exterior[0].suppressionMultiplier,0.8);
 assert.ok(r.exterior[0].targetIds.includes(S));assert.ok(!r.exterior[0].targetIds.includes(B));
 assert.equal(u(r.state,B).cohesion,100);assert.equal(u(r.state,A).cohesion,100);
 assert.deepEqual(r.state.boltAnchors,[{positionId:P,batteryIds:[B,B2],firedPhase:1}]);
 assert.equal(r.melee.length,0);
});
test('barrage alone against defending archers does not manufacture target mass or attrition',()=>{
 const {state,config}=setup();set(state,[K,S],'HN');
 const r=resolveSiegePhase(state,[{kind:'ballista-barrage',unitId:B,to:P}],config);
 assert.equal(r.exterior.length,0);assert.equal(r.melee.length,0);assert.equal(u(r.state,B).cohesion,100);
});
test('vault waits for prior anchor, skips climb, fights and never captures on arrival',()=>{
 let {state:s,config}=setup();s=order(s,[K],'black-knight-vault',P);s=order(s,[B],'ballista-barrage',P);
 let r=resolveOrderedSiegePhase(s,config);assert.equal(u(r.state,K).locationId,'EWOP_1_APP');assert.ok(r.commandPlan.blocked.some(x=>x.reason==='bolt-anchor-required'));
 s=r.state;r=resolveOrderedSiegePhase(s,config);
 assert.equal(u(r.state,K).locationId,P);assert.equal(r.state.positions.find(p=>p.id===P).controller,'coalition');
 assert.ok(r.melee.some(m=>m.hostCP>0&&m.coalitionCP===60));assert.equal(r.state.standingOrders.find(o=>o.unitIds.includes(K)).status,'fulfilled');
});
test('expired anchor, no nexus leap, wrong sector and non-knight rejected',()=>{
 let {state,config}=setup();let s=resolveSiegePhase(state,[{kind:'ballista-barrage',unitId:B,to:P}],config).state;
 assert.throws(()=>resolveMovementPhase(s,[{kind:'black-knight-vault',unitId:S,to:P}],config),/Black Knight/);
 set(s,[K],'HN');assert.throws(()=>resolveMovementPhase(s,[{kind:'black-knight-vault',unitId:K,to:P}],config),/approach or climb/);
 set(s,[K],'WWOP_1_APP');assert.throws(()=>resolveMovementPhase(s,[{kind:'black-knight-vault',unitId:K,to:P}],config),/approach or climb/);
 assert.throws(()=>resolveMovementPhase(s,[{kind:'ballista-barrage',unitId:B,to:'WWOP_1'}],config),/target outer/);
 s=resolveSiegePhase(s,[],config).state;set(s,[K],'EWOP_1_APP');assert.throws(()=>resolveMovementPhase(s,[{kind:'black-knight-vault',unitId:K,to:P}],config),/active bolt/);
});
test('Archer melee and spearmen/men-at-arms CP are unchanged; only ranged support reduced',()=>{
 const {state,config}=setup();set(state,[M,S],P);set(state,[A],'EWIP_1');
 const r=resolveSiegePhase(state,[{kind:'ballista-barrage',unitId:B,to:P}],{...config,innerSupportClearLanes:{'east-wall':true}});
 assert.equal(r.melee[0].coalitionCP,150+100*0.8*0.8);
});
test('GM condition update is immediate; disabled battery neither barrages nor auto-depletes',()=>{
 const {state,config}=setup();
 let s=applyCommand(state,{action:'equipment-condition',unitIds:[B],condition:0,expectedPhase:0});
 assert.equal(s.phase,0);assert.equal(u(s,B).cohesion,0);
 assert.throws(()=>resolveMovementPhase(s,[{kind:'ballista-barrage',unitId:B,to:P}],config),/surviving battery/);
 assert.throws(()=>applyCommand(s,{action:'equipment-condition',unitIds:[S],condition:0,expectedPhase:0}),/only Ballista/);
 assert.throws(()=>applyCommand(s,{action:'equipment-condition',unitIds:[B],condition:105,expectedPhase:0}),/between/);
 s=applyCommand(s,{action:'equipment-condition',unitIds:[B],condition:60,expectedPhase:0});
 assert.equal(u(s,B).cohesion,60);
});
test('old C2c checkpoint adds exactly four reserve batteries; anchors and condition round-trip',t=>{
 const dir=mkdtempSync(join(tmpdir(),'hud-ballista-'));t.after(()=>rmSync(dir,{recursive:true,force:true}));
 const old=loadScenario();
 old.state.units=old.state.units.filter(u=>u.typeId!=='shroud-ballista');old.config.deployment.units=old.config.deployment.units.filter(u=>u.typeId!=='shroud-ballista');
 for(const types of [old.config.hostTypes.unitTypes,old.unitTypes])for(const x of types.filter(u=>u.id==='shroud-ballista')){delete x.batterySize;delete x.plannedBatteryCount;delete x.conditionMode;}
 u(old.state,K).locationId='EWOP_1_APP';createSessionStore(dir,old).checkpoint(old);
 const sc=loadScenario(),store=createSessionStore(dir,sc);Object.assign(sc,store.recover().session);
 assert.equal(sc.state.units.length,160);assert.equal(u(sc.state,K).locationId,'EWOP_1_APP');assert.equal(u(sc.state,B).locationId,'HN');
 set(sc.state,[B],'EWOP_1_APP');sc.state=order(sc.state,[B],'ballista-barrage',P);
 const r=resolveDashboardPhase(sc);Object.assign(sc,{state:r.next,lastPhase:r.report,eventFeed:r.view.eventFeed});
 assert.ok(r.report.briefing.entries.some(x=>x.templateId==='ballista-barrage'));
 sc.state=applyCommand(sc.state,{action:'equipment-condition',unitIds:[B],condition:40,expectedPhase:1});store.checkpoint(sc);
 const restored=store.recover().session;assert.equal(u(restored.state,B).cohesion,40);assert.equal(restored.state.boltAnchors[0].positionId,P);
});
test('live HTTP registers GM battery condition without resolving a phase',async()=>{
 const sc=loadScenario(),server=createDashboardServer(sc);await new Promise(r=>server.listen(0,'127.0.0.1',r));
 try{
  const res=await fetch('http://127.0.0.1:'+server.address().port+'/api/orders',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'equipment-condition',unitIds:[B],condition:0,expectedPhase:0})});
  assert.equal(res.status,200);const view=await res.json();assert.equal(view.phase,0);assert.equal(view.units.find(u=>u.id===B).cohesion,0);
 }finally{await new Promise(r=>server.close(r));}
});

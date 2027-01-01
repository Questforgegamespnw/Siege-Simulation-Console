import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {loadScenario,projectState} from '../src/adapters/ui-state-adapter.js';
import {applyCommand} from '../src/adapters/ui-command-adapter.js';
import {resolveOrderedSiegePhase,planPersistentOrders} from '../src/engine/persistent-orders.js';
import {resolveMovementPhase} from '../src/engine/movement-resolver.js';
import {resolveDashboardPhase} from '../src/adapters/ui-phase-adapter.js';
import {createSessionStore} from '../src/adapters/ui-persistence.js';
import {createDashboardServer} from '../server.js';
const C='HO_CHV_01',P='HO_THP_01',B='HO_SBE_01',K='HO_BKN_01',M='CO_MAA_01',D='DSP_1';
const u=(s,id)=>s.units.find(x=>x.id===id);
const pos=(s,id=D)=>s.positions.find(x=>x.id===id);
const occupy=(s,id,p=D)=>{u(s,id).locationId=p;pos(s,p).controller='host';};
const issue=(s,id,verb,targetId=D)=>applyCommand(s,{action:'issue',faction:'host',unitIds:[id],verb,targetId});
const step=(s,c)=>resolveOrderedSiegePhase(s,c).state;
const hero=(s,id,suspended,projectedCohesion=u(s,id).cohesion)=>applyCommand(s,{action:'hero-intervention',unitId:id,suspended,projectedCohesion,expectedPhase:s.phase});
const gm=(s,operation)=>applyCommand(s,{action:'dawnstone-control',operation,expectedPhase:s.phase});
test('Priest can profane a local ward, never corrupt Dawnstone or trigger Host victory',()=>{
 let {state:s,config:c}=loadScenario();occupy(s,P);
 assert.throws(()=>issue(s,P,'corrupt-dawnstone'),/cannot execute/);assert.throws(()=>issue(s,K,'profane-ward'),/cannot execute/);
 s=issue(s,P,'profane-ward');s=step(s,c);
 assert.deepEqual(s.dawnstone.wardProfanedIds,[D]);assert.equal(s.dawnstone.corrupted,false);assert.equal(s.dawnstone.outcome,null);
 assert.equal(s.standingOrders[0].status,'fulfilled');assert.equal(pos(s).controller,'host');
});
test('objective access requires same secured position, not reserve, muster, airborne, or enemy occupancy',()=>{
 let {state:s,config:c}=loadScenario();
 s=issue(s,C,'corrupt-dawnstone');assert.equal(planPersistentOrders(s,c).orders.length,0);
 u(s,C).locationId=D;
 assert.equal(planPersistentOrders(s,c).orders.length,0);
 pos(s).controller='host';u(s,M).locationId=D;
 assert.equal(planPersistentOrders(s,c).orders.length,0);u(s,M).locationId='DB';
 assert.equal(planPersistentOrders(s,c).orders.length,1);
 u(s,C).locationId='DSMP';assert.throws(()=>resolveMovementPhase(s,[{kind:'corrupt-dawnstone',unitId:C,to:D}],c),/secured objective/);
});
test('Commander corruption progresses over two phases; hero suspension pauses without losing progress',()=>{
 let {state:s,config:c}=loadScenario();occupy(s,C);s=issue(s,C,'corrupt-dawnstone');
 s=step(s,c);assert.equal(s.dawnstone.corruption.progress,1);
 s=hero(s,C,true);s=step(s,c);s=step(s,c);assert.equal(s.dawnstone.corruption.progress,1);
 s=hero(s,C,false);s=step(s,c);assert.equal(s.dawnstone.corruption.progress,2);
 assert.equal(s.dawnstone.corrupted,true);assert.equal(s.dawnstone.outcome.winner,'host');
 assert.equal(s.dawnstone.outcome.reason,'corrupted');assert.throws(()=>step(s,c),/objective resolved/);
});
test('loss of secure access or new order resets incomplete corruption, queued heroic death prevents it',()=>{
 let {state:s,config:c}=loadScenario();occupy(s,C);s=issue(s,C,'corrupt-dawnstone');s=step(s,c);
 u(s,M).locationId=D;s=step(s,c);assert.equal(s.dawnstone.corruption,null);u(s,M).locationId='DB';
 s=step(s,c);assert.equal(s.dawnstone.corruption.progress,1);
 s=issue(s,C,'hold-position',undefined);s=step(s,c);assert.equal(s.dawnstone.corruption,null);
 s=issue(s,C,'corrupt-dawnstone');s=hero(s,C,false,0);s=step(s,c);assert.equal(s.dawnstone.corruption,null);
});
test('Siege Beast damage is separate from gate integrity; three uninterrupted phases disable base',()=>{
 let {state:s,config:c}=loadScenario();occupy(s,B);s.gateIntegrity=44;s=issue(s,B,'damage-dawnstone');
 s=step(s,c);assert.equal(s.gateIntegrity,44);assert.equal(s.dawnstone.baseDamaged,true);assert.equal(s.dawnstone.baseDisabled,false);
 assert.equal(s.standingOrders[0].status,'active');assert.equal(s.dawnstone.outcome,null);
 s=step(s,c);assert.equal(s.dawnstone.demolition.progress,2);assert.equal(s.dawnstone.baseDisabled,false);
 s=step(s,c);assert.equal(s.dawnstone.demolition.progress,3);assert.equal(s.dawnstone.baseDisabled,true);assert.equal(s.standingOrders[0].status,'fulfilled');assert.equal(s.dawnstone.outcome.winner,'host');assert.equal(s.dawnstone.outcome.reason,'base-disabled');
});
test('GM sunrise is immediate and can succeed despite lost local wards or ordinary sector losses',()=>{
 let {state:s}=loadScenario();s.dawnstone.wardProfanedIds=[D];pos(s).controller='host';
 const r=gm(s,'sunrise');assert.equal(r.phase,s.phase);assert.equal(r.dawnstone.outcome.winner,'coalition');assert.equal(r.dawnstone.outcome.reason,'golden-barrier');
 assert.equal(s.dawnstone.outcome,null);assert.throws(()=>gm(r,'network-disrupted'),/resolved/);
 assert.throws(()=>applyCommand(s,{action:'dawnstone-control',operation:'sunrise',expectedPhase:1}),/Phase changed/);
 assert.equal(gm(s,'network-disrupted').dawnstone.outcome.winner,'host');
});
test('real objective events appear in briefing and checkpoint supports manual outcome plus backwards migration',t=>{
 const sc=loadScenario(),dir=mkdtempSync(join(tmpdir(),'hud-dawn-'));t.after(()=>rmSync(dir,{recursive:true,force:true}));
 delete sc.state.dawnstone;const store=createSessionStore(dir,sc);store.checkpoint(sc);
 Object.assign(sc,store.recover().session);assert.equal(sc.state.dawnstone.outcome,null);
 occupy(sc.state,C);sc.state=issue(sc.state,C,'corrupt-dawnstone');
 const r=resolveDashboardPhase(sc);Object.assign(sc,{state:r.next,lastPhase:r.report,eventFeed:r.view.eventFeed});
 assert.equal(r.view.dawnstone.corruption.progress,1);assert.ok(r.report.briefing.entries.some(e=>e.templateId==='dawnstone-corruption-progress'));
 store.checkpoint(sc);assert.equal(store.recover().session.state.dawnstone.corruption.progress,1);
 sc.state=gm(sc.state,'sunrise');store.checkpoint(sc);assert.equal(store.recover().session.state.dawnstone.outcome.winner,'coalition');
});
test('HTTP declares first light without resolving another combat phase',async()=>{
 const sc=loadScenario(),server=createDashboardServer(sc,{logger:{error(){}}});await new Promise(r=>server.listen(0,'127.0.0.1',r));
 try{
  const base='http://127.0.0.1:'+server.address().port;
  const send=(path,body)=>fetch(base+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
  const r=await send('/api/orders',{action:'dawnstone-control',operation:'sunrise',expectedPhase:0});
  assert.equal(r.status,200);const v=await r.json();assert.equal(v.phase,0);assert.equal(v.dawnstone.outcome.winner,'coalition');
  assert.equal((await send('/api/phase/resolve',{expectedPhase:0})).status,409);assert.equal(sc.state.phase,0);
 }finally{await new Promise(r=>server.close(r));}
});

test('Commander can travel through real macro route, capture, then channel without teleporting',()=>{
 let {state:s,config:c}=loadScenario();u(s,C).locationId='GHIP_2';pos(s,'GHIP_2').controller='host';
 s=issue(s,C,'assault-sector','dawnstone');s=step(s,c);assert.match(u(s,C).locationId,/^EN_ROUTE:/);
 s=step(s,c);assert.match(u(s,C).locationId,/^DSP_/);const dest=u(s,C).locationId;
 if(pos(s,dest).controller!=='host')s=step(s,c);
 assert.equal(pos(s,dest).controller,'host');s=issue(s,C,'corrupt-dawnstone',dest);s=step(s,c);
 assert.equal(s.dawnstone.corruption.progress,1);
});

test('hero interruption resets demolition progress but corruption follows its separate pause rule',()=>{
 let {state:s,config:c}=loadScenario();occupy(s,B);s=issue(s,B,'damage-dawnstone');
 s=step(s,c);s=step(s,c);assert.equal(s.dawnstone.demolition.progress,2);
 s=hero(s,B,true);s=step(s,c);assert.equal(s.dawnstone.demolition,null);assert.equal(s.dawnstone.baseDamaged,true);assert.equal(s.dawnstone.outcome,null);
 s=hero(s,B,false);s=step(s,c);assert.equal(s.dawnstone.demolition.progress,1);
 s=step(s,c);assert.equal(s.dawnstone.demolition.progress,2);s=step(s,c);assert.equal(s.dawnstone.outcome.reason,'base-disabled');
});

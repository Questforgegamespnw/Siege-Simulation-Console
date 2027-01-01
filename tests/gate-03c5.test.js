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
import {reachableHostNodes} from '../src/lib/movement.js';
const A='HO_SBE_01',B='HO_SBE_02',K='HO_BKN_01',C='HO_CHV_01',P='GHOP_2_APP',I='GHIP_2',M='CO_MAA_01';
const u=(s,id)=>s.units.find(x=>x.id===id);
const issue=(s,ids,verb,targetId)=>applyCommand(s,{action:'issue',faction:'host',unitIds:ids,verb,targetId});
const phase=(s,c)=>resolveOrderedSiegePhase(s,c).state;
const hero=(s,id,suspended,projectedCohesion=u(s,id).cohesion)=>applyCommand(s,{action:'hero-intervention',unitId:id,suspended,projectedCohesion,expectedPhase:s.phase});
test('two reserve beasts stage then exactly thirteen uninterrupted attack phases breach gate',()=>{
 let {state:s,config:c}=loadScenario();
 assert.equal(s.units.filter(u=>u.typeId==='siege-beast').length,2);
 s=issue(s,[A,B],'batter-gate');s=phase(s,c);
 assert.equal(s.gateIntegrity,100);assert.equal(u(s,A).locationId,P);assert.equal(u(s,B).locationId,P);
 for(let n=1;n<=13;n++){s=phase(s,c);assert.equal(s.gateIntegrity,Math.max(0,100-8*n));}
 assert.equal(s.events.filter(e=>e.kind==='gate-battered'||e.kind==='gate-breached').length,13);
 assert.equal(s.events.filter(e=>e.kind==='gate-breached').length,1);
 assert.equal(s.standingOrders[0].status,'fulfilled');
 assert.equal(s.positions.find(p=>p.id===I).controller,'coalition');
 assert.equal(s.gateAttackerId,undefined);
});
test('active slot stays with suspended beast and resumes after release; other beast waits',()=>{
 let {state:s,config:c}=loadScenario();u(s,A).locationId=P;u(s,B).locationId=P;
 s=issue(s,[A,B],'batter-gate');s=phase(s,c);assert.equal(s.gateAttackerId,A);
 s=hero(s,A,true);for(let n=0;n<3;n++)s=phase(s,c);
 assert.equal(s.gateIntegrity,92);assert.equal(s.gateAttackerId,A);
 assert.equal(s.commandBlockages[B].reason,'gate-frontage-occupied');
 s=hero(s,A,false);s=phase(s,c);assert.equal(s.gateIntegrity,84);
 s=hero(s,A,false,0);s=phase(s,c);assert.equal(s.gateIntegrity,76);assert.equal(s.gateAttackerId,B);
});
test('reissuing active beast to hold releases slot; escort staging independent and dispatch limited',()=>{
 let {state:s,config:c}=loadScenario();
 s=issue(s,[K,C],'stage-gate');s=issue(s,[A,B],'batter-gate');s=phase(s,c);
 assert.equal(s.units.filter(u=>u.locationId===P).length,3);
 s=phase(s,c);assert.equal(s.units.filter(u=>u.locationId===P).length,4);
 assert.equal(s.gateIntegrity,92);s=issue(s,[A],'hold-position');
 assert.equal(s.gateAttackerId,undefined);s=phase(s,c);assert.equal(s.gateAttackerId,B);
});
test('only Siege Beasts can batter gate; direct orders reject invalid location, gate frontage and entry before breach',()=>{
 let {state:s,config:c}=loadScenario();
 assert.throws(()=>issue(s,[K],'batter-gate'),/Siege Beast/);
 assert.throws(()=>resolveMovementPhase(s,[{kind:'batter-gate',unitId:A,to:P}],c),/gate approach/);
 u(s,A).locationId=P;u(s,B).locationId=P;u(s,K).locationId=P;
 assert.throws(()=>resolveMovementPhase(s,[{kind:'batter-gate',unitId:A,to:P},{kind:'batter-gate',unitId:B,to:P}],c),/frontage/);
 assert.throws(()=>resolveMovementPhase(s,[{kind:'gate-entry',unitId:K,to:I}],c),/breached gate/);
 assert.throws(()=>resolveMovementPhase(s,[{kind:'host-step',unitId:K,to:I}],c),/physical Host access/);
});
test('breach route opens on the following phase, creates contact without ownership, and participates in combat',()=>{
 let {state:s,config:c}=loadScenario();s.gateIntegrity=8;u(s,A).locationId=P;u(s,K).locationId=P;u(s,M).locationId=I;
 s=issue(s,[A],'batter-gate');s=issue(s,[K],'hold-position');
 s=phase(s,c);assert.equal(s.gateIntegrity,0);assert.equal(u(s,K).locationId,P);
 s=issue(s,[K],'assault-sector','gatehouse');
 const r=resolveOrderedSiegePhase(s,c);s=r.state;
 assert.equal(u(s,K).locationId,I);assert.equal(s.positions.find(p=>p.id===I).controller,'coalition');
 assert.equal(r.melee[0].hostCP,50);assert.equal(r.melee[0].coalitionCP,150);
});
test('breach edge only participates in secured corridor after both breach and actual capture',()=>{
 let {state:s,config:c}=loadScenario();s.positions.find(p=>p.id===I).controller='host';
 assert.equal(reachableHostNodes(s,c.hostTopology).has(I),false);
 s.gateIntegrity=0;assert.equal(reachableHostNodes(s,c.hostTopology).has(I),true);
});
test('gate report, narrative, UI and checkpoint preserve actual integrity and suspension',t=>{
 const sc=loadScenario(),dir=mkdtempSync(join(tmpdir(),'hud-gate-'));t.after(()=>rmSync(dir,{recursive:true,force:true}));
 u(sc.state,A).locationId=P;sc.state=issue(sc.state,[A],'batter-gate');
 let r=resolveDashboardPhase(sc);assert.equal(r.view.gate.integrity,92);assert.equal(r.view.gate.attackerId,A);
 assert.ok(r.report.briefing.entries.some(e=>e.templateId==='gate-battered'));
 Object.assign(sc,{state:hero(r.next,A,true),lastPhase:r.report,eventFeed:r.view.eventFeed});
 const store=createSessionStore(dir,sc);store.checkpoint(sc);const rec=store.recover().session;
 assert.equal(rec.state.gateIntegrity,92);assert.equal(rec.state.gateAttackerId,A);assert.equal(u(rec.state,A).heroSuspended,true);
});
test('exact pre-gate checkpoint migrates two reserve beasts without changing old state',t=>{
 const old=loadScenario(),dir=mkdtempSync(join(tmpdir(),'hud-gate-old-'));t.after(()=>rmSync(dir,{recursive:true,force:true}));
 old.config.deployment.units=old.config.deployment.units.filter(u=>u.typeId!=='siege-beast');old.state.units=old.state.units.filter(u=>u.typeId!=='siege-beast');
 for(const topology of [old.config.hostTopology,old.topology.host])topology.edges=topology.edges.filter(e=>e.kind!=='gate-breach');
 delete old.state.gateIntegrity;u(old.state,K).locationId=P;
 // Produce a real legacy envelope without using new initial-state validation.
 const storeOld=createSessionStore(dir,old);storeOld.checkpoint(old);
 const sc=loadScenario(),rec=createSessionStore(dir,sc).recover().session;
 assert.equal(rec.state.gateIntegrity,100);assert.equal(rec.state.units.length,165);
 assert.equal(u(rec.state,A).locationId,'HN');assert.equal(u(rec.state,K).locationId,P);
});

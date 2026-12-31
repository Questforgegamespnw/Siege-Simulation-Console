import test from 'node:test';
import assert from 'node:assert/strict';
import {loadScenario} from '../src/adapters/ui-state-adapter.js';
import {applyCommand} from '../src/adapters/ui-command-adapter.js';
import {planPersistentOrders,resolveOrderedSiegePhase} from '../src/engine/persistent-orders.js';
import {resolveMovementPhase} from '../src/engine/movement-resolver.js';

const W='HO_WRA_01',A='CO_MAA_01',B='CO_MAA_02',C='CO_MAA_03';
const unit=(s,id)=>s.units.find(u=>u.id===id);
const order=(s,ids,to,mode='exact',verb='reinforce')=>applyCommand(s,{action:'issue',faction:'coalition',unitIds:ids,verb,targetId:to,deploymentMode:mode});
const setup=(where='EWMP')=>{const {state:s,config}=loadScenario();unit(s,W).locationId=where;for(const id of [A,B,C])unit(s,id).locationId='DB';return {s,config};};
const advance=(s,config)=>resolveOrderedSiegePhase(s,config);
test('known Wraith incursion: exact reinforcement arrives and fights at East muster',()=>{
 let {s,config}=setup();s=order(s,[A],'EWIP_1');
 const plan=planPersistentOrders(s,config);
 assert.deepEqual(plan.orders,[{kind:'zone-move',unitId:A,to:'EWMP',route:'tunnel',assault:true}]);
 s=advance(s,config).state;
 assert.equal(unit(s,A).locationId,`EN_ROUTE:${A}`);
 const r=advance(s,config);s=r.state;
 assert.equal(unit(s,A).locationId,'EWMP');
 assert.ok(r.melee.some(m=>m.clusterId==='EWMP-defense'&&m.hostCP>0&&m.coalitionCP>0));
 assert.equal(s.positions.find(p=>p.id==='EWMP').controller,null);
 assert.equal(s.standingOrders[0].status,'active');
});
test('batch formations enter contested staging muster subject to friendly two-space capacity',()=>{
 let {s,config}=setup();s=order(s,[A,B,C],'EWIP_2','formation');
 const p=planPersistentOrders(s,config);
 assert.equal(p.orders.length,2);assert.ok(p.orders.every(o=>o.to==='EWMP'&&o.assault&&o.route==='tunnel'));
 s=advance(s,config).state;const r=advance(s,config);s=r.state;
 assert.equal([A,B,C].filter(id=>unit(s,id).locationId==='EWMP').length,2);
 assert.ok(r.melee.some(m=>m.clusterId==='EWMP-defense'&&m.coalitionCP>0&&m.hostCP>0));
 assert.equal(unit(s,C).locationId,'DB');
 // Restore an effective Wraith to isolate the next movement decision from balance.
 unit(s,W).cohesion=100;
 assert.ok(planPersistentOrders(s,config).orders.every(o=>o.kind!=='local-move'));
});
test('Wraith arrives during transit: already queued movement converts to contact',()=>{
 let {s,config}=setup('HN');s=order(s,[A],'EWIP_1');
 s=advance(s,config).state;assert.equal(s.pendingOrders[0].assault,false);
 unit(s,W).locationId='EWMP';
 const r=advance(s,config);
 assert.equal(unit(r.state,A).locationId,'EWMP');
 assert.ok(r.movementEvents.some(e=>e.kind==='zone-assault-contact'&&e.unitId===A));
 assert.ok(r.melee.some(m=>m.clusterId==='EWMP-defense'));
});
test('departed for assault but Wraith leaves before arrival: normal arrival',()=>{
 let {s,config}=setup();s=order(s,[A],'EWIP_1');
 s=advance(s,config).state;unit(s,W).locationId='HN';
 const r=advance(s,config);
 assert.equal(unit(r.state,A).locationId,'EWMP');
 assert.ok(r.movementEvents.some(e=>e.kind==='zone-arrival'&&e.unitId===A));
});
test('physical tunnel capacity still blocks queued arrivals until a friendly slot opens',()=>{
 let {s,config}=setup();s=resolveMovementPhase(s,[{kind:'zone-move',unitId:A,to:'EWMP',route:'tunnel',assault:true}],config);
 unit(s,B).locationId='EWMP';unit(s,C).locationId='EWMP';
 s=resolveMovementPhase(s,[],config);
 assert.equal(unit(s,A).locationId,`EN_ROUTE:${A}`);
 assert.ok(s.events.some(e=>e.kind==='zone-arrival-blocked'&&e.unitId===A));
 unit(s,B).locationId='DB';s=resolveMovementPhase(s,[],config);
 assert.equal(unit(s,A).locationId,'EWMP');
});
test('withdraw toward DB through an occupied muster fights at the entrance first',()=>{
 let {s,config}=setup();unit(s,A).locationId='EWIP_1';
 s=order(s,[A],'DB','exact','withdraw');
 assert.deepEqual(planPersistentOrders(s,config).orders,[{kind:'local-assault',unitId:A,to:'EWMP'}]);
 const r=advance(s,config);
 assert.equal(unit(r.state,A).locationId,'EWMP');
 assert.ok(r.melee.some(m=>m.clusterId==='EWMP-defense'));
});
test('effective muster defenders deny onward local movement; broken ones do not',()=>{
 let {s,config}=setup();unit(s,A).locationId='EWMP';
 assert.throws(()=>resolveMovementPhase(s,[{kind:'local-move',unitId:A,to:'EWIP_1'}],config),/muster transit/);
 unit(s,W).cohesion=25;
 const next=resolveMovementPhase(s,[{kind:'local-move',unitId:A,to:'EWIP_1'}],config);
 assert.equal(unit(next,A).locationId,'EWIP_1');
});
test('fully fallen defensive line still allows batch to stage two companies into hostile muster',()=>{
 let {s,config}=setup();
 for(const p of s.positions.filter(p=>p.sectorId==='east-wall'&&['inner','outer'].includes(p.zone)))p.controller='host';
 s=order(s,[A,B,C],'EWIP_2','formation');
 const plan=planPersistentOrders(s,config);
 assert.deepEqual(plan.formationTargets[s.standingOrders[0].id],{});
 assert.equal(plan.orders.length,2);
 assert.ok(plan.orders.every(o=>o.to==='EWMP'&&o.assault));
 s=advance(s,config).state;const r=advance(s,config);s=r.state;
 assert.equal([A,B,C].filter(id=>unit(s,id).locationId==='EWMP').length,2);
 assert.equal(unit(s,C).locationId,'DB');
 assert.ok(r.melee.some(m=>m.clusterId==='EWMP-defense'&&m.hostCP>0&&m.coalitionCP>0));
 assert.ok(s.positions.filter(p=>p.sectorId==='east-wall'&&['inner','outer'].includes(p.zone)).every(p=>p.controller==='host'));
 assert.equal(s.standingOrders[0].status,'active');
});

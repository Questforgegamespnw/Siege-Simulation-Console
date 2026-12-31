import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {loadScenario,projectState} from '../src/adapters/ui-state-adapter.js';
import {applyCommand} from '../src/adapters/ui-command-adapter.js';
import {resolveOrderedSiegePhase,planPersistentOrders} from '../src/engine/persistent-orders.js';
import {resolveSiegePhase} from '../src/engine/phase-resolver.js';
import {resolveMovementPhase} from '../src/engine/movement-resolver.js';
import {resolveDashboardPhase} from '../src/adapters/ui-phase-adapter.js';
import {createSessionStore} from '../src/adapters/ui-persistence.js';
import {createDashboardServer} from '../server.js';
import {positionState} from '../src/lib/position-state.js';
import {targetMass} from '../src/lib/ranged-fire.js';
const K='HO_BKN_01',W='HO_WRA_01',S='HO_SWM_01',H='HO_HAR_01',A='CO_MAA_01',ARC='CO_ARC_01',B='HO_BAL_01',P='EWOP_1';
const u=(s,id)=>s.units.find(x=>x.id===id);
const set=(s,ids,p)=>ids.forEach(id=>u(s,id).locationId=p);
const gm=(s,id,{suspended=false,cpReductionPercent=0,projectedCohesion=u(s,id).pendingHeroCohesion??u(s,id).cohesion}={})=>applyCommand(s,{action:'hero-intervention',unitId:id,suspended,cpReductionPercent,projectedCohesion,expectedPhase:s.phase});
const order=(s,ids,verb,targetId)=>applyCommand(s,{action:'issue',faction:'host',unitIds:ids,verb,targetId});
test('single entity suspension excludes CP and attrition but retains physical presence, frontage and ownership',()=>{
 let {state:s,config}=loadScenario();set(s,[K,S,A],P);
 s=gm(s,K,{suspended:true});
 const r=resolveSiegePhase(s,[],config);
 assert.equal(r.melee[0].hostCP,45);
 assert.ok(!r.melee[0].changes.some(c=>c.unitId===K));assert.equal(u(r.state,K).cohesion,100);
 assert.equal(u(r.state,K).locationId,P);assert.equal(positionState(r.state,P).contested,true);
 assert.ok(positionState(r.state,P).occupants.some(x=>x.id===K));assert.equal(positionState(r.state,P).owner,'coalition');
 assert.ok(r.state.events.some(e=>e.kind==='hero-cp-suspended'&&e.unitId===K));
});
test('isolated hero engagement does not manufacture garrison melee or exterior attrition',()=>{
 let {state:s,config}=loadScenario();set(s,[K,A],P);s=gm(s,K,{suspended:true});
 assert.equal(resolveSiegePhase(s,[],config).melee.length,0);
 set(s,[K],'EWOP_1_APP');set(s,[ARC],P);
 const r=resolveSiegePhase(s,[],config);assert.equal(r.exterior.length,0);assert.equal(u(r.state,K).cohesion,100);
});
test('hero suspension pauses persistent orders, direct actions and queued movement until released',()=>{
 let {state:s,config}=loadScenario();set(s,[K],'EWOP_1_APP');
 s=order(s,[K],'assault-sector','east-wall');s=gm(s,K,{suspended:true});
 assert.equal(planPersistentOrders(s,config).orders.length,0);
 assert.throws(()=>resolveMovementPhase(s,[{kind:'host-step',unitId:K,to:'EWOP_1_CLM'}],config),/Hero-engaged/);
 s=resolveOrderedSiegePhase(s,config).state;assert.equal(s.standingOrders[0].status,'active');assert.equal(u(s,K).locationId,'EWOP_1_APP');
 s=gm(s,K,{suspended:false});s=resolveOrderedSiegePhase(s,config).state;assert.equal(u(s,K).locationId,'EWOP_1_CLM');
});
test('queued coalition-roll outcome is editable and applies once before CP and attrition',()=>{
 let {state:s,config}=loadScenario();set(s,[K,A],P);
 s=gm(s,K,{projectedCohesion:75});s=gm(s,K,{projectedCohesion:50});assert.equal(u(s,K).cohesion,100);assert.equal(s.phase,0);
 const before=structuredClone(s);const r=resolveSiegePhase(s,[],config);assert.deepEqual(s,before);
 assert.equal(r.melee[0].hostCP,25);assert.equal(u(r.state,K).pendingHeroCohesion,undefined);
 assert.equal(r.melee[0].changes.find(c=>c.unitId===K).before,50);
 assert.equal(r.state.events.filter(e=>e.kind==='hero-cohesion-adjusted').length,1);
 const next=resolveSiegePhase(r.state,[],config);assert.equal(next.state.events.filter(e=>e.kind==='hero-cohesion-adjusted').length,1);
});
test('zero queued cohesion prevents standing movement and clears suspension',()=>{
 let {state:s,config}=loadScenario();s=order(s,[K],'assault-sector','east-wall');s=gm(s,K,{suspended:true,projectedCohesion:0});
 assert.equal(planPersistentOrders(s,config).orders.length,0);
 const r=resolveOrderedSiegePhase(s,config);assert.equal(u(r.state,K).cohesion,0);assert.equal(u(r.state,K).locationId,'HN');
 assert.equal(r.state.standingOrders[0].status,'exhausted');assert.equal(u(r.state,K).heroSuspended,undefined);
});
test('mass formations use configurable partial CP reduction, retain attrition, and do not shrink target mass',()=>{
 let {state:s,config}=loadScenario();set(s,[S,A],P);
 s=gm(s,S,{cpReductionPercent:40,projectedCohesion:80});
 const r=resolveSiegePhase(s,[],config);
 assert.ok(Math.abs(r.melee[0].hostCP-21.6)<1e-9);
 assert.ok(r.melee[0].changes.some(c=>c.unitId===S));assert.equal(u(r.state,S).heroCPReductionPercent,40);
 const def=config.hostTypes.unitTypes.find(x=>x.id==='swarmer');
 assert.equal(targetMass({...u(s,S),cohesion:80},def),36);
 assert.throws(()=>gm(s,S,{suspended:true}),/single-entity/);assert.throws(()=>gm(s,H,{suspended:true}),/single-entity/);
 assert.throws(()=>gm(s,K,{cpReductionPercent:20}),/full suspension/);assert.throws(()=>gm(s,B),/living Host combat/);
 let moved=loadScenario();moved.state=gm(moved.state,S,{cpReductionPercent:30});moved.state=order(moved.state,[S],'assault-sector','east-wall');
 assert.match(u(resolveOrderedSiegePhase(moved.state,moved.config).state,S).locationId,/APP/);
});
test('queued hero damage cannot be replenished as current-phase fighting loss',()=>{
 let {state:s,config}=loadScenario();set(s,[S,A],P);set(s,['HO_SWM_02'],'EWOP_1_CLM');
 s=gm(s,S,{projectedCohesion:70,cpReductionPercent:25});
 const r=resolveSiegePhase(s,[],{...config,swarmerReinforcement:true});
 assert.ok(u(r.state,S).cohesion<=70+1e-8);assert.equal(r.melee[0].changes.find(c=>c.unitId===S).before,70);
});
test('staged shroud archer held by heroes stops directly shooting without deleting its assignment',()=>{
 let {state:s,config}=loadScenario();const sha='HO_SHA_01';set(s,[sha],'EWOP_1_APP');set(s,[A],P);
 s=order(s,[sha],'shroud-arrow',A);s=gm(s,sha,{suspended:true});
 const r=resolveOrderedSiegePhase(s,config);assert.equal(r.shroud.length,0);assert.equal(r.state.standingOrders[0].status,'active');
});
test('checkpoint saves pending projected cohesion and both intervention modes; events distinguish result and CP hold',t=>{
 const dir=mkdtempSync(join(tmpdir(),'hud-hero-'));t.after(()=>rmSync(dir,{recursive:true,force:true}));
 const sc=loadScenario();sc.state=gm(sc.state,K,{suspended:true,projectedCohesion:65});sc.state=gm(sc.state,S,{cpReductionPercent:25});
 const store=createSessionStore(dir,sc);store.checkpoint(sc);Object.assign(sc,store.recover().session);
 const view=projectState(sc.state,sc.unitTypes);
 assert.equal(view.units.find(x=>x.id===K).projectedHeroCohesion,65);assert.equal(view.units.find(x=>x.id===K).heroCPMultiplier,0);
 assert.equal(view.units.find(x=>x.id===S).heroCPMultiplier,0.75);
 const r=resolveDashboardPhase(sc);
 assert.ok(r.report.feed.some(e=>e.kind==='hero-cohesion-adjusted'));assert.ok(r.report.feed.some(e=>e.kind==='hero-cp-suspended'));assert.ok(r.report.feed.some(e=>e.kind==='hero-cp-reduced'));
 Object.assign(sc,{state:r.next,lastPhase:r.report,eventFeed:r.view.eventFeed});store.checkpoint(sc);
 assert.equal(u(store.recover().session.state,K).cohesion,65);
});
test('live endpoint records and clears an edit without changing phase or actual cohesion',async()=>{
 const sc=loadScenario(),server=createDashboardServer(sc);await new Promise(r=>server.listen(0,'127.0.0.1',r));
 try{
 const post=async payload=>await fetch('http://127.0.0.1:'+server.address().port+'/api/orders',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});
 let r=await post({action:'hero-intervention',unitId:W,suspended:true,projectedCohesion:55,expectedPhase:0});
 assert.equal(r.status,200);let v=await r.json();assert.equal(v.phase,0);assert.equal(v.units.find(x=>x.id===W).cohesion,100);assert.equal(v.units.find(x=>x.id===W).heroSuspended,true);
 r=await post({action:'hero-intervention',unitId:W,suspended:false,projectedCohesion:100,expectedPhase:0});
 v=await r.json();assert.equal(v.units.find(x=>x.id===W).pendingHeroCohesion,undefined);assert.equal(v.units.find(x=>x.id===W).heroSuspended,false);
 assert.equal((await post({action:'hero-intervention',unitId:K,suspended:true,projectedCohesion:0,expectedPhase:9})).status,400);
 }finally{await new Promise(r=>server.close(r));}
});

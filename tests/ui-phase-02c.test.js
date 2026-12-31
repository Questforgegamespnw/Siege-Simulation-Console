import test from 'node:test';
import assert from 'node:assert/strict';
import {loadScenario,projectState} from '../src/adapters/ui-state-adapter.js';
import {applyCommand} from '../src/adapters/ui-command-adapter.js';
import {resolveDashboardPhase} from '../src/adapters/ui-phase-adapter.js';
import {resolveOrderedSiegePhase} from '../src/engine/siege-engine.js';
import {createDashboardServer} from '../server.js';
const issue=(f,unitIds,verb,targetId)=>({action:'issue',faction:f,unitIds,verb,targetId});
const unit=(s,id)=>s.units.find(u=>u.id===id);
const step=sc=>{const r=resolveDashboardPhase(sc);sc.state=r.next;sc.lastPhase=r.report;return r;};
async function withServer(sc,fn,options){
 const server=createDashboardServer(sc,options);await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const base='http://127.0.0.1:'+server.address().port;
 const post=(path,body,headers={})=>fetch(base+path,{method:'POST',headers:{'Content-Type':'application/json',...headers},body:JSON.stringify(body)});
 const read=()=>fetch(base+'/api/state').then(r=>r.json());
 try{await fn(post,read);}finally{await new Promise(r=>server.close(r));}
}
test('phase adapter matches canonical engine exactly; idle phase is valid and input immutable',()=>{
 const sc=loadScenario(),before=structuredClone(sc.state),expected=resolveOrderedSiegePhase(sc.state,sc.config).state;
 const r=resolveDashboardPhase(sc);
 assert.deepEqual(r.next,expected);assert.deepEqual(sc.state,before);assert.equal(r.view.phase,1);assert.equal(r.report.movement.length,0);
 assert.equal(sc.config.swarmerReinforcement,false);assert.equal(sc.config.blindVolley,false);
});
test('selected later Swarmers deploy; other companies remain at Nexus and shared three-company dispatch limit holds',()=>{
 const sc=loadScenario(),ids=sc.state.units.filter(u=>u.typeId==='swarmer').slice(-6).map(u=>u.id);
 for(const id of ids)sc.state=applyCommand(sc.state,issue('host',[id],'assault-east-wall'));
 const r=step(sc);assert.equal(r.report.movement.length,3);assert.equal(new Set(r.report.movement.map(m=>m.to)).size,3);assert.ok(r.report.movement.every(m=>ids.includes(m.unitId)&&m.to.endsWith('_APP')));
 assert.equal(sc.state.units.filter(u=>u.typeId==='swarmer'&&!ids.includes(u.id)&&u.locationId!=='HN').length,0);
 assert.ok(r.view.standingOrders.every(o=>o.status==='active'));
});
test('HTTP resolution shows real departures, arrivals, fulfilled reinforcement, active assault, combat and fresh occupancy',async()=>{
 const sc=loadScenario(),h=sc.state.units.filter(u=>u.typeId==='swarmer').slice(-6).map(u=>u.id),c=sc.state.units.find(u=>u.typeId==='men-at-arms').id;
 await withServer(sc,async(post,read)=>{
  assert.equal((await post('/api/orders',issue('coalition',[c],'reinforce','EWOP_1'))).status,200);
  assert.equal((await post('/api/orders',issue('host',h,'assault-east-wall'))).status,200);
  const resolve=async phase=>{const response=await post('/api/phase/resolve',{expectedPhase:phase});assert.equal(response.status,200);return response.json();};
  let p=await resolve(0);assert.equal(p.phase,1);assert.equal(unit(p,c).locationId,'EN_ROUTE:'+c);
  assert.equal(p.pendingOrders.find(o=>o.unitId===c).arrivalPhase,2);
  assert.ok(!p.positions.find(x=>x.id==='DB').occupantUnitIds.includes(c));
  assert.equal(p.lastPhase.movement.length,4);assert.deepEqual(await read(),p);
  p=await resolve(1);assert.equal(unit(p,c).locationId,'EWMP');assert.ok(p.positions.find(x=>x.id==='EWMP').occupantUnitIds.includes(c));assert.equal(p.pendingOrders.length,0);
  p=await resolve(2);assert.ok(p.lastPhase.blockages.some(b=>b.unitId===c));assert.equal(p.standingOrders.find(o=>o.unitIds.includes(c)).status,'active');
  p=await resolve(3);assert.equal(p.phase,4);assert.equal(unit(p,c).locationId,'EWOP_1');assert.ok(unit(p,c).cohesion<100);assert.ok(p.lastPhase.melee.length);assert.ok(p.lastPhase.cohesion.length);
  assert.equal(p.standingOrders.find(o=>o.unitIds.includes(c)).status,'fulfilled');assert.equal(p.standingOrders.find(o=>o.unitIds.includes(h[0])).status,'active');
  assert.equal(p.positions.find(x=>x.id==='EWOP_1').contested,true);assert.deepEqual(await read(),p);
  assert.ok(p.events.some(e=>e.kind==='zone-departure'));assert.ok(p.events.some(e=>e.kind==='zone-arrival'));
  const latest=p.lastPhase;
  assert.equal((await post('/api/orders',issue('coalition',[c],'hold-position'))).status,200);
  assert.deepEqual((await read()).lastPhase,latest);
 });
});
test('unopposed capture projects ownership and sector decline, without creating combat casualties',()=>{
 const sc=loadScenario(),h=sc.state.units.find(u=>u.typeId==='swarmer');h.locationId='EWOP_1';
 sc.state=applyCommand(sc.state,issue('host',[h.id],'assault-east-wall'));
 const r=step(sc);
 assert.equal(r.view.positions.find(p=>p.id==='EWOP_1').owner,'host');
 assert.ok(r.report.positions.some(p=>p.id==='EWOP_1'&&p.previousOwner==='coalition'&&p.owner==='host'));
 assert.equal(r.view.sectors.find(s=>s.id==='east-wall').held,7);assert.equal(r.report.cohesion.length,0);
});
test('concurrent duplicate resolves commit only once; stale, malformed and cross-origin requests cannot advance',async()=>{
 const sc=loadScenario();await withServer(sc,async(post,read)=>{
  assert.equal((await post('/api/phase/resolve',{})).status,400);
  assert.equal((await post('/api/phase/resolve',{expectedPhase:0},{Origin:'https://other.example'})).status,403);
  const outcomes=await Promise.all([post('/api/phase/resolve',{expectedPhase:0}),post('/api/phase/resolve',{expectedPhase:0})]);
  assert.deepEqual(outcomes.map(x=>x.status).sort(),[200,409]);assert.equal(sc.state.phase,1);
  const v=await read();assert.equal((await post('/api/phase/resolve',{expectedPhase:0})).status,409);assert.deepEqual(await read(),v);
 });
});
test('engine failure returns 500 and preserves previous phase, commands and report',async()=>{
 const sc=loadScenario();step(sc);const before=structuredClone(sc.state),report=structuredClone(sc.lastPhase);
 sc.config={...sc.config,rangedRules:null};
 const errors=[];
 await withServer(sc,async(post,read)=>{
  assert.equal((await post('/api/phase/resolve',{expectedPhase:1})).status,500);
  assert.deepEqual(sc.state,before);assert.deepEqual(sc.lastPhase,report);
  assert.deepEqual(await read(),JSON.parse(JSON.stringify(projectState(before,sc.unitTypes,sc.config.controlRules,report))));
 },{logger:{error:e=>errors.push(e)}});
 assert.equal(errors.length,1);assert.match(errors[0].message,/complete movement\/combat configuration/);
});

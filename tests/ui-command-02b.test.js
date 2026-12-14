import test from 'node:test';
import assert from 'node:assert/strict';
import {loadScenario} from '../src/adapters/ui-state-adapter.js';
import {applyCommand} from '../src/adapters/ui-command-adapter.js';
import {createDashboardServer} from '../server.js';
const ids=(s,f,t)=>s.units.filter(u=>u.faction===f&&(!t||u.typeId===t)).map(u=>u.id);
const issue=(f,unitIds,verb,targetId)=>({action:'issue',faction:f,unitIds,verb,targetId});
const physical=s=>({phase:s.phase,units:s.units,positions:s.positions,routes:s.routes,pendingOrders:s.pendingOrders,events:s.events});
test('UI Host batch and Coalition reinforcement register without advancing or moving',()=>{
 const {state:s}=loadScenario(),before=structuredClone(s),h=ids(s,'host','swarmer').slice(0,3),c=ids(s,'coalition','archer').slice(0,2);
 const a=applyCommand(s,issue('host',h,'assault-east-wall','east-wall'));
 const b=applyCommand(a,issue('coalition',c,'reinforce','EWIP_1'));
 assert.deepEqual(b.standingOrders.map(o=>o.unitIds),[h,c]);assert.equal(b.standingOrders[0].targetId,'east-wall');assert.equal(b.standingOrders[1].targetId,'EWIP_1');assert.deepEqual(physical(b),physical(before));assert.deepEqual(s,before);
});
test('UI individual instruction and later batch replace only selected companies; cancel preserves others',()=>{
 const {state:s}=loadScenario(),h=ids(s,'host','swarmer').slice(0,3);
 let n=applyCommand(s,issue('host',h,'assault-east-wall'));
 n=applyCommand(n,issue('host',[h[0]],'hold-position'));assert.deepEqual(n.standingOrders.map(o=>o.unitIds),[h.slice(1),[h[0]]]);
 n=applyCommand(n,issue('host',h.slice(0,2),'assault-east-wall'));assert.deepEqual(n.standingOrders.map(o=>o.unitIds),[[h[2]],h.slice(0,2)]);
 n=applyCommand(n,{action:'cancel',id:n.standingOrders[1].id});assert.deepEqual(n.standingOrders[0].unitIds,[h[2]]);assert.equal(n.standingOrders.length,1);assert.deepEqual(physical(n),physical(s));
});
test('UI rotate records one explicit pair without moving it',()=>{
 const {state:s}=loadScenario(),c=ids(s,'coalition').slice(0,2),n=applyCommand(s,issue('coalition',c,'rotate'));
 assert.deepEqual(n.standingOrders[0].pairs,[c]);assert.deepEqual(physical(n),physical(s));
});
test('UI invalid instructions reject atomically',()=>{
 const {state:s}=loadScenario(),before=structuredClone(s),h=ids(s,'host','swarmer')[0],c=ids(s,'coalition')[0],special=s.units.find(u=>u.faction==='host'&&u.typeId!=='swarmer').id;
 for(const cmd of [null,{},issue('host',[h,h],'hold-position'),issue('host',[c],'hold-position'),issue('host',[special],'assault-east-wall'),issue('host',[h],'assault-east-wall','west-wall'),issue('coalition',[c],'reinforce','missing'),issue('coalition',[c],'rotate'),issue('host',[h],'reinforce','EWIP_1'),issue('host',['missing'],'hold-position'),{action:'cancel',id:'missing'}]){assert.throws(()=>applyCommand(s,cmd));assert.deepEqual(s,before);}
});
test('HTTP command registration, refresh, replacement, cancellation and validation use authoritative state',async()=>{
 const scenario=loadScenario(),before=structuredClone(scenario.state),h=ids(before,'host','swarmer').slice(0,3),server=createDashboardServer(scenario);await new Promise(r=>server.listen(0,'127.0.0.1',r));
 try{const base='http://127.0.0.1:'+server.address().port;const send=(cmd,headers={})=>fetch(base+'/api/orders',{method:'POST',headers:{'Content-Type':'application/json',...headers},body:JSON.stringify(cmd)});const read=()=>fetch(base+'/api/state').then(r=>r.json());
 let r=await send(issue('host',h,'assault-east-wall'));assert.equal(r.status,200);let v=await r.json();assert.equal(v.phase,0);assert.deepEqual(v.standingOrders,(await read()).standingOrders);
 r=await send(issue('host',[h[0]],'hold-position'));assert.equal(r.status,200);v=await r.json();assert.equal(v.standingOrders.length,2);const snapshot=structuredClone(scenario.state);
 assert.equal((await send(issue('host',[h[0]],'assault-east-wall','west-wall'))).status,400);assert.equal((await send(issue('host',[h[0]],'hold-position'),{Origin:'https://other.example'})).status,403);assert.equal((await fetch(base+'/api/orders',{method:'POST',headers:{'Content-Type':'application/json'},body:'{'})).status,400);assert.deepEqual(scenario.state,snapshot);
 assert.equal((await send({action:'cancel',id:v.standingOrders[1].id})).status,200);assert.deepEqual((await read()).standingOrders[0].unitIds,h.slice(1));assert.equal((await fetch(base+'/api/phase/resolve',{method:'POST'})).status,405);assert.deepEqual(physical(scenario.state),physical(before));
 }finally{await new Promise(r=>server.close(r));}
});

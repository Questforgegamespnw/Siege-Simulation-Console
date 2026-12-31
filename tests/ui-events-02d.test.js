import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {loadScenario,projectState} from '../src/adapters/ui-state-adapter.js';
import {resolveDashboardPhase} from '../src/adapters/ui-phase-adapter.js';
import {buildPhaseFeed,describeBlockage,projectBlockages} from '../src/adapters/ui-event-adapter.js';
import {applyCommand} from '../src/adapters/ui-command-adapter.js';
import {resolveOrderedSiegePhase} from '../src/engine/siege-engine.js';
import {createDashboardServer} from '../server.js';

const issue=(f,unitIds,verb,targetId)=>({action:'issue',faction:f,unitIds,verb,targetId});
const setup=()=>{const sc=loadScenario();const c=sc.state.units.find(u=>u.typeId==='men-at-arms').id,h=sc.state.units.filter(u=>u.typeId==='swarmer').slice(-6).map(u=>u.id);sc.state=applyCommand(sc.state,issue('coalition',[c],'reinforce','EWOP_1'));sc.state=applyCommand(sc.state,issue('host',h,'assault-east-wall'));return {sc,c,h};};
const step=sc=>{const r=resolveDashboardPhase(sc);sc.state=r.next;sc.lastPhase=r.report;sc.eventFeed=r.view.eventFeed;return r;};
const blank=()=>({phase:1,events:[],positions:[],cohesion:[],orders:[],melee:[]});
async function withServer(sc,fn,options){
 const server=createDashboardServer(sc,options);await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const base='http://127.0.0.1:'+server.address().port;
 const read=()=>fetch(base+'/api/state').then(r=>r.json());
 const post=(path,body)=>fetch(base+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
 try{await fn({read,post,base});}finally{await new Promise(r=>server.close(r));}
}

test('reporting preserves each raw event, engine state and stable historical identities across four phases',()=>{
 const {sc,c}=setup();
 for(let i=0;i<4;i++){
  const pre=structuredClone(sc.state),prior=structuredClone(sc.eventFeed??[]),expected=resolveOrderedSiegePhase(sc.state,sc.config).state;
  const r=resolveDashboardPhase(sc);
  assert.deepEqual(sc.state,pre);assert.deepEqual(r.next,expected);
  assert.deepEqual(r.report.feed.filter(e=>e.source==='engine').map(e=>e.facts),r.report.events);
  assert.deepEqual(r.view.eventFeed.slice(0,prior.length),prior);
  assert.equal(new Set(r.view.eventFeed.map(e=>e.id)).size,r.view.eventFeed.length);
  Object.assign(sc,{state:r.next,lastPhase:r.report,eventFeed:r.view.eventFeed});
 }
 const feed=sc.eventFeed;
 assert.ok(feed.some(e=>e.kind==='zone-departure'&&e.unitIds.includes(c)&&e.category==='movement'&&e.priority==='routine'));
 assert.ok(feed.some(e=>e.kind==='zone-arrival'&&e.sectorIds.includes('east-wall')));
 assert.ok(feed.some(e=>e.kind==='standing-order-blocked'&&e.priority==='attention'&&e.detail.includes('planner')));
 assert.ok(feed.some(e=>e.kind==='standing-order-unblocked'));
 assert.ok(feed.some(e=>e.kind==='combat-resolved'&&e.detail.includes('CP')&&e.sectorIds.includes('east-wall')));
 assert.ok(feed.some(e=>e.kind==='order-status-changed'&&e.facts.status==='fulfilled'));
 assert.ok(feed.some(e=>e.kind==='cohesion-changed'&&e.unitIds.includes(c)&&e.source==='snapshot'));
});
test('capture, challenge and physical contestation remain distinct; sector change is a snapshot fact',()=>{
 const sc=loadScenario(),h=sc.state.units.find(u=>u.typeId==='swarmer');h.locationId='EWOP_1';sc.state=applyCommand(sc.state,issue('host',[h.id],'assault-east-wall'));
 const r=step(sc),feed=r.report.feed;
 assert.ok(feed.some(e=>e.kind==='capture-committed'&&e.detail.includes('not yet resolved')));
 assert.ok(feed.some(e=>e.kind==='position-claimed'&&e.priority==='attention'&&e.sectorIds.includes('east-wall')));
 assert.ok(!feed.some(e=>e.kind==='position-state-changed'&&e.detail.includes('Ownership:')));
 const before=projectState(loadScenario().state,sc.unitTypes),after=structuredClone(before);
 const p=after.positions.find(p=>p.id==='EWOP_1');p.contested=true;
 after.sectors.find(x=>x.id==='east-wall').condition=3;
 const report={...blank(),events:[{phase:1,kind:'assault-contact',unitId:h.id,positionId:p.id},{phase:1,kind:'position-contested',positionId:p.id,faction:'coalition'}],positions:[{id:p.id,previousOwner:p.owner,owner:p.owner,previousContested:false,contested:true,previousControlChallenge:false,controlChallenge:false}]};
 const mapped=buildPhaseFeed(report,before,after);
 assert.ok(mapped.some(e=>e.detail.includes('Contact is not capture')));
 assert.ok(mapped.some(e=>e.title.includes('control challenge')));
 assert.ok(mapped.some(e=>e.detail==='Physical contestation began'));
 assert.ok(mapped.some(e=>e.kind==='sector-condition-changed'&&e.detail==='6/6 → 3/6'));
 assert.ok(!mapped.some(e=>e.kind==='position-claimed'));
});
test('cohesion significance respects projected threshold, net replacement outcomes and unknown event preservation',()=>{
 const sc=loadScenario(),before=projectState(sc.state,sc.unitTypes),after=structuredClone(before);
 after.breakThreshold=40;
 const ids=after.units.slice(0,4).map(u=>u.id);
 const report={...blank(),events:[{phase:1,kind:'swarmer-replacement',frontlineId:ids[0],donorId:ids[1],amount:12.5},{phase:1,kind:'unknown-new-event',custom:{x:1}},{phase:1,kind:'zone-arrival-blocked',unitId:ids[2],to:'EWMP'}],cohesion:[{unitId:ids[0],before:55,after:40},{unitId:ids[1],before:55,after:45},{unitId:ids[2],before:40,after:50},{unitId:ids[3],before:5,after:0}]};
 const feed=buildPhaseFeed(report,before,after),c=feed.filter(e=>e.category==='cohesion');
 assert.deepEqual(c.map(e=>e.priority),['attention','routine','attention','attention']);
 assert.match(c[0].title,/threshold/);assert.match(c[2].title,/above/);assert.match(c[3].title,/depleted/);
 assert.ok(feed.some(e=>e.category==='reinforcement'&&e.detail.includes('12.5')));
 assert.deepEqual(feed.find(e=>e.kind==='unknown-new-event').facts,report.events[1]);
 assert.match(feed.find(e=>e.kind==='zone-arrival-blocked').detail,/did not report a specific cause/);
});
test('blockage descriptions are conservative and obsolete assignments do not retain warnings',()=>{
 const {sc,c}=setup(),o=sc.state.standingOrders.find(o=>o.unitIds.includes(c));
 sc.state.commandBlockages={[c]:{unitId:c,reason:'no-local-path',orderId:o.id}};
 assert.match(projectBlockages(sc.state)[0].explanation,/could not validate a local path/);
 assert.match(describeBlockage('future-reason'),/no further explanation/);
 assert.equal(typeof describeBlockage('toString'),'string');
 sc.state=applyCommand(sc.state,issue('coalition',[c],'hold-position'));
 assert.deepEqual(projectBlockages(sc.state),[]);
 assert.equal(sc.state.commandBlockages[c].orderId,o.id); // raw diagnostics untouched
});
test('HTTP feed survives refresh and order edits, and stale or failed phase requests never append events',async()=>{
 const {sc,c}=setup(),errors=[];await withServer(sc,async({read,post})=>{
  const a=await post('/api/phase/resolve',{expectedPhase:0});assert.equal(a.status,200);
  const view=await a.json();assert.ok(view.eventFeed.length);assert.deepEqual((await read()).eventFeed,view.eventFeed);
  assert.equal((await post('/api/orders',issue('coalition',[c],'hold-position'))).status,200);
  assert.deepEqual((await read()).eventFeed,view.eventFeed);
  assert.equal((await post('/api/phase/resolve',{expectedPhase:0})).status,409);
  sc.config={...sc.config,rangedRules:null};
  assert.equal((await post('/api/phase/resolve',{expectedPhase:1})).status,500);
  assert.deepEqual((await read()).eventFeed,view.eventFeed);assert.equal(sc.state.phase,1);
 },{logger:{error:e=>errors.push(e)}});
 assert.equal(errors.length,1);assert.match(errors[0].message,/complete movement\/combat configuration/);
});
test('dashboard event log filters and raw inspection operate on actual HTTP state (DOM stub)',async()=>{
 const {sc}=setup();for(let i=0;i<4;i++)step(sc);
 await withServer(sc,async({base})=>{
  const nodes=new Map();
  const el=id=>{if(!nodes.has(id))nodes.set(id,{id,value:['eventCategory','eventSector','eventPriority','eventPhase'].includes(id)?'all':'',checked:false,textContent:'',innerHTML:'',scrollTop:0,disabled:false,open:false,querySelectorAll:()=>[],addEventListener(){},showModal(){this.open=true},close(){this.open=false}});return nodes.get(id);};
  const ctx={document:{getElementById:el,addEventListener(){}},console,fetch:(path,opts)=>fetch(base+path,opts),location:{reload(){}}};
  await vm.runInNewContext(readFileSync(new URL('../ui/app.js',import.meta.url),'utf8'),ctx);
  assert.equal(el('phase').textContent,'04');assert.match(el('narration').innerHTML,/phase-digest/);
  el('log').onclick();assert.match(el('logRows').innerHTML,/Melee resolved/);
  el('eventPhase').value='1';el('eventPhase').onchange();assert.doesNotMatch(el('logRows').innerHTML,/Melee resolved/);assert.match(el('logRows').innerHTML,/departed/);
  el('eventPhase').value='all';el('eventCategory').value='combat';el('eventCategory').onchange();assert.match(el('logRows').innerHTML,/Melee resolved/);assert.doesNotMatch(el('logRows').innerHTML,/assignment obstructed/);
  el('eventCategory').value='all';el('eventSector').value='east-wall';el('eventSector').onchange();assert.match(el('logRows').innerHTML,/Melee resolved/);
  el('eventPriority').value='attention';el('eventPriority').onchange();assert.doesNotMatch(el('logRows').innerHTML,/departed/);
  el('logFilter').value='__not_here__';el('logFilter').oninput();assert.match(el('logRows').innerHTML,/No events match/);
  el('logFilter').value='';el('eventFacts').checked=true;el('eventFacts').onchange();assert.match(el('logRows').innerHTML,/Recorded facts/);
  el('rawLog').onclick();assert.match(el('rawRows').innerHTML,/combat-resolved/);
  el('rawFilter').value='zone-departure';el('rawFilter').oninput();assert.match(el('rawRows').innerHTML,/zone-departure/);assert.doesNotMatch(el('rawRows').innerHTML,/combat-resolved/);
  el('structuredLog').onclick();assert.match(el('modalTitle').textContent,/Battlefield event log/);
  el('closeModal').onclick();el('resolve').onclick();await el('confirmResolve').onclick();
  assert.equal(el('phase').textContent,'05');assert.match(el('modalTitle').textContent,/Resolution summary/);
  el('phaseLog').onclick();assert.equal(el('eventPhase').value,'5');
  assert.match(el('logRows').innerHTML,/Phase 5/);assert.doesNotMatch(el('logRows').innerHTML,/Phase 1<\/span>/);
 });
});

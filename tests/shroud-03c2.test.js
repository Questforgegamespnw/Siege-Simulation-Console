import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,readFileSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import vm from 'node:vm';
import {loadScenario} from '../src/adapters/ui-state-adapter.js';
import {applyCommand} from '../src/adapters/ui-command-adapter.js';
import {resolveOrderedSiegePhase} from '../src/engine/persistent-orders.js';
import {resolveDashboardPhase} from '../src/adapters/ui-phase-adapter.js';
import {resolveMovementPhase} from '../src/engine/movement-resolver.js';
import {positionState} from '../src/lib/position-state.js';
import {createSessionStore} from '../src/adapters/ui-persistence.js';
import {createDashboardServer} from '../server.js';

const SHA='HO_SHA_01', W='HO_WRA_01', A='CO_ARC_01', P='EWIP_1';
const byId=(s,id)=>s.units.find(u=>u.id===id);
const order=(s,verb,targetId,unitIds=[SHA])=>applyCommand(s,{action:'issue',faction:'host',unitIds,verb,targetId});
const step=(s,c)=>resolveOrderedSiegePhase(s,c);
const setup=()=>{const sc=loadScenario();byId(sc.state,SHA).locationId='EWOP_1_APP';byId(sc.state,A).locationId=P;return sc;};
const advance=sc=>{const r=resolveDashboardPhase(sc);Object.assign(sc,{state:r.next,lastPhase:r.report,eventFeed:r.view.eventFeed});return r;};
test('Shroud Archer can stage, then fire at a surviving defender using canonical aggregate CP; no ownership or suppression',()=>{
 const sc=setup(),{state,config}=sc;
 let s=order(state,'shroud-arrow',A);const r=step(s,config);s=r.state;
 assert.equal(r.shroud[0].rangedCP,15);assert.equal(byId(s,A).cohesion,98);
 assert.deepEqual(s.shroudMarks,[{positionId:P,targetUnitId:A,markedPhase:1}]);
 assert.equal(s.standingOrders[0].status,'active');assert.equal(positionState(s,P).owner,'coalition');
 assert.equal(positionState(s,P).contested,false);assert.equal(r.melee.length,0);
});
test('leap waits before mark exists, then enters physically in next phase and uses one exchange 20% disruption',()=>{
 const {state,config}=setup();
 let s=order(state,'wraith-leap',P,[W]);s=order(s,'shroud-arrow',A);
 let r=step(s,config);s=r.state;
 assert.equal(byId(s,W).locationId,'HN');assert.ok(r.commandPlan.blocked.some(b=>b.reason==='shroud-mark-required'));
 s=order(s,'hold-position',undefined);r=step(s,config);s=r.state;
 assert.equal(byId(s,W).locationId,P);assert.equal(positionState(s,P).owner,'coalition');assert.ok(positionState(s,P).contested);
 assert.equal(r.melee.length,1);assert.equal(r.melee[0].hostCP,20);
 assert.ok(Math.abs(r.melee[0].coalitionCP-47.04)<1e-9);
 assert.deepEqual(r.melee[0].cpMultipliers,{[A]:0.8});
 assert.equal(s.standingOrders.find(o=>o.unitIds.includes(W)).status,'fulfilled');
 assert.equal(s.shroudMarks.length,0);
 const prior=byId(s,A).cohesion;r=step(s,config);
 assert.equal(r.melee[0].cpMultipliers,undefined);assert.ok(Math.abs(r.melee[0].coalitionCP-prior*0.6)<1e-9);
});
test('a batch of Wraiths can leap into full conventional frontage; disruption never stacks',()=>{
 const {state,config}=setup();let s=step(order(state,'shroud-arrow',A),config).state;
 for(let i=1;i<=3;i++)byId(s,'HO_SWM_0'+i).locationId=P;
 s=order(s,'hold-position');s=order(s,'wraith-leap',P,[W,'HO_WRA_02']);
 const r=step(s,config);s=r.state;
 assert.equal(byId(s,W).locationId,P);assert.equal(byId(s,'HO_WRA_02').locationId,P);
 assert.deepEqual(r.melee[0].cpMultipliers,{[A]:0.8});
 assert.equal(r.melee[0].hostCP,175);
 assert.equal(byId(s,W).leapEntryPositionId,P);
 assert.equal(positionState(s,P).owner,'coalition');
});
test('Wraith footprints do not consume later conventional slots; ordinary movement still respects frontage',()=>{
 const {state,config}=setup();
 let s=step(order(state,'shroud-arrow',A),config).state;
 s=step(order(order(s,'hold-position'),'wraith-leap',P,[W,'HO_WRA_02']),config).state;
 // Move regular Host formations in from the captured/penetrable outer lane.
 for(let i=1;i<=4;i++)byId(s,'HO_SWM_0'+i).locationId='EWOP_1';
 s.positions.find(p=>p.id==='EWOP_1').controller='host';
 const moves=[1,2,3].map(i=>({kind:'local-assault',unitId:'HO_SWM_0'+i,to:P}));
 assert.doesNotThrow(()=>resolveMovementPhase(s,moves,config));
 assert.throws(()=>resolveMovementPhase(s,[...moves,{kind:'local-assault',unitId:'HO_SWM_04',to:P}],config),/frontage/);
});
test('fatal arrows, expired marks and relocated targets do not open leap access',()=>{
 const {state,config}=setup();byId(state,A).cohesion=1;
 let s=step(order(state,'shroud-arrow',A),config).state;assert.equal(byId(s,A).cohesion,0);assert.equal(s.shroudMarks.length,0);
 const sc=setup();s=step(order(sc.state,'shroud-arrow',A),config).state;
 const expired=step(order(s,'hold-position'),config).state;
 assert.equal(expired.shroudMarks.length,0);
 assert.equal(byId(step(order(expired,'wraith-leap',P,[W]),config).state,W).locationId,'HN');
 byId(s,A).locationId='EWIP_2';
 const r=step(order(order(s,'hold-position'),'wraith-leap',P,[W]),config);
 assert.equal(byId(r.state,W).locationId,'HN');
});
test('direct fire adds only independent incoming loss to a melee target, does not duplicate CP or suppress',()=>{
 const {state,config}=setup();
 byId(state,'HO_SWM_01').locationId=P;
 const r=step(order(state,'shroud-arrow',A),config);
 assert.equal(r.melee.length,1);assert.equal(r.melee[0].hostCP,45);
 assert.equal(r.melee[0].coalitionCP,60);assert.equal(r.shroud[0].changes[0].loss,2);
 const meleeLoss=r.melee[0].changes.find(c=>c.unitId===A).loss;
 assert.equal(byId(r.state,A).cohesion,100-meleeLoss-2);
});
test('range, wrong unit types, tunnel and immature mark are rejected or blocked',()=>{
 const {state,config}=setup();byId(state,SHA).locationId='WWOP_1_APP';
 let r=step(order(state,'shroud-arrow',A),config);assert.equal(r.shroud.length,0);assert.equal(r.commandPlan.blocked[0].reason,'shroud-arrow-out-of-coverage');
 assert.throws(()=>order(state,'shroud-arrow',A,[W]),/Shroud Archer/);
 assert.throws(()=>order(state,'wraith-leap','DB',[W]),/surface leap/);
 assert.throws(()=>order(state,'wraith-leap',P,[SHA]),/requires Wraith/);
 assert.throws(()=>resolveMovementPhase(state,[{kind:'wraith-leap',unitId:W,to:P}],config),/requires active/);
});
test('marks, actual Wraith contact, narrative and assignment survive checkpoint restore; legacy saves remain valid',t=>{
 const sc=setup(),dir=mkdtempSync(join(tmpdir(),'hud-shroud-'));t.after(()=>rmSync(dir,{recursive:true,force:true}));
 const store=createSessionStore(dir,sc);sc.state=order(sc.state,'shroud-arrow',A);let r=advance(sc);
 assert.ok(r.view.positions.find(p=>p.id===P).shroudMarkedUnitIds.includes(A));
 assert.ok(r.report.briefing.entries.some(e=>e.templateId==='shroud-mark'));
 store.checkpoint(sc);Object.assign(sc,store.recover().session);
 assert.equal(sc.state.shroudMarks[0].targetUnitId,A);
 sc.state=order(order(sc.state,'hold-position'),'wraith-leap',P,[W]);r=advance(sc);
 assert.ok(r.report.briefing.entries.some(e=>e.templateId==='wraith-leap'));assert.ok(r.view.positions.find(p=>p.id===P).contested);
 store.checkpoint(sc);Object.assign(sc,store.recover().session);assert.equal(byId(sc.state,W).leapEntryPositionId,P);
 const legacy=loadScenario();store.saveManual(legacy);assert.equal(store.restore('manual').state.phase,0);
});
test('live dashboard can register marks and leap orders; marked position is visible',async()=>{
 const sc=setup(),server=createDashboardServer(sc);await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const base='http://127.0.0.1:'+server.address().port,nodes=new Map(),handlers=new Map();
 const el=id=>{if(!nodes.has(id))nodes.set(id,{id,value:'',checked:false,textContent:'',innerHTML:'',scrollTop:0,disabled:false,open:false,querySelectorAll:()=>[],addEventListener(){},showModal(){this.open=true},close(){this.open=false}});return nodes.get(id)};
 const select=id=>handlers.get('click').forEach(fn=>fn({target:{closest:sel=>sel.includes('[data-group]')?{dataset:{group:id}}:null}}));
 try{
  await vm.runInNewContext(readFileSync(new URL('../ui/app.js',import.meta.url),'utf8'),{document:{getElementById:el,addEventListener:(k,v)=>{if(!handlers.has(k))handlers.set(k,[]);handlers.get(k).push(v);}},console,fetch:(path,opts)=>fetch(base+path,opts),sessionStorage:{getItem(){return null},setItem(){}},location:{reload(){}}});
  select(SHA);el('issue').onclick();assert.match(el('modalBody').innerHTML,/Fire Shroud Arrow/);
  el('verb').value='shroud-arrow';el('verb').onchange();assert.match(el('targetFields').innerHTML,/CO_ARC_01/);
  el('target').value=A;el('commandForm').onsubmit({preventDefault(){}});
  for(let i=0;i<100&&!el('hostOrders').innerHTML.includes('Fire Shroud Arrow');i++)await new Promise(r=>setTimeout(r,5));
  el('resolve').onclick();await el('confirmResolve').onclick();assert.match(el('board').innerHTML,/Shroud marked/);
  select(W);el('issue').onclick();el('verb').value='wraith-leap';el('verb').onchange();assert.match(el('targetFields').innerHTML,/MARKED/);
  el('target').value=P;el('commandForm').onsubmit({preventDefault(){}});
  for(let i=0;i<100&&!el('hostOrders').innerHTML.includes('Wraith Leap');i++)await new Promise(r=>setTimeout(r,5));
  el('resolve').onclick();await el('confirmResolve').onclick();
  assert.equal(byId(sc.state,W).locationId,P);
 }finally{await new Promise(r=>server.close(r));}
});

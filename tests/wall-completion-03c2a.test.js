import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {loadScenario,projectState} from '../src/adapters/ui-state-adapter.js';
import {applyCommand} from '../src/adapters/ui-command-adapter.js';
import {resolveOrderedSiegePhase,planPersistentOrders} from '../src/engine/persistent-orders.js';
import {resolveDashboardPhase} from '../src/adapters/ui-phase-adapter.js';
import {localPath,localNetwork} from '../src/lib/local-network.js';
import {resolveMovementPhase} from '../src/engine/movement-resolver.js';
import {createSessionStore} from '../src/adapters/ui-persistence.js';
const W='HO_WRA_01', A='CO_MAA_01';
const unit=(s,id)=>s.units.find(u=>u.id===id);
const pos=(s,id)=>s.positions.find(p=>p.id===id);
const order=(s,ids,sector)=>applyCommand(s,{action:'issue',faction:'host',unitIds:ids,verb:'assault-sector',targetId:sector});
const held=(s,sector)=>s.positions.filter(p=>p.sectorId===sector&&p.countsForSectorCondition&&p.controller==='coalition').length;
const advance=sc=>{const r=resolveDashboardPhase(sc);Object.assign(sc,{state:r.next,lastPhase:r.report,eventFeed:r.view.eventFeed});return r;};
function nearFall(prefix,sector){
 const sc=loadScenario();
 for(const p of sc.state.positions.filter(p=>p.sectorId===sector&&p.countsForSectorCondition&&!['4','5'].includes(p.id.at(-1))))p.controller='host';
 unit(sc.state,W).locationId=prefix+'IP_1';unit(sc.state,W).leapEntryPositionId=prefix+'IP_1';
 sc.state=order(sc.state,[W],sector);return sc;
}
test('reproduce 2/8 East Wall stall: existing assault reaches inner 4 then 5 via muster, claims separately, reaches 0/8',()=>{
 const sc=nearFall('EW','east-wall');assert.equal(held(sc.state,'east-wall'),2);
 let r=advance(sc);assert.equal(unit(sc.state,W).locationId,'EWIP_4');assert.equal(held(sc.state,'east-wall'),2);
 assert.deepEqual(r.report.events.find(e=>e.kind==='local-reposition').path,['EWIP_1','EWMP','EWIP_4']);
 assert.equal(pos(sc.state,'EWIP_4').controller,'coalition');assert.equal(unit(sc.state,W).leapEntryPositionId,undefined);
 advance(sc);assert.equal(held(sc.state,'east-wall'),1);
 advance(sc);assert.equal(unit(sc.state,W).locationId,'EWIP_5');assert.equal(held(sc.state,'east-wall'),1);
 r=advance(sc);assert.equal(held(sc.state,'east-wall'),0);
 assert.equal(r.view.sectors.find(s=>s.id==='east-wall').condition,0);
 assert.ok(r.report.briefing.entries.some(e=>e.templateId==='host-claim'));
 r=advance(sc);assert.equal(r.report.movement.length,0);assert.equal(held(sc.state,'east-wall'),0);
});
test('same two-position endgame fix on West Wall; batch does not dogpile when both are available',()=>{
 const sc=nearFall('WW','west-wall');unit(sc.state,'HO_WRA_02').locationId='WWIP_2';
 sc.state=order(sc.state,[W,'HO_WRA_02'],'west-wall');advance(sc);
 assert.deepEqual(new Set([unit(sc.state,W).locationId,unit(sc.state,'HO_WRA_02').locationId]),new Set(['WWIP_4','WWIP_5']));
 advance(sc);assert.equal(held(sc.state,'west-wall'),0);
});
test('full muster defense still denies movement to 4/5; assault planner fights actual muster instead',()=>{
 const sc=nearFall('EW','east-wall');unit(sc.state,A).locationId='EWMP';
 assert.throws(()=>localPath(sc.state,sc.config.fortress,unit(sc.state,W),'EWIP_4',{routes:sc.config.routes}),/unblocked/);
 assert.deepEqual(planPersistentOrders(sc.state,sc.config).orders,[{kind:'local-assault',unitId:W,to:'EWMP'}]);
 const r=advance(sc);assert.equal(unit(sc.state,W).locationId,'EWMP');assert.equal(held(sc.state,'east-wall'),2);
 assert.ok(r.report.melee.some(m=>m.clusterId==='EWMP-defense'));
});
test('broken muster defender permits traversal but pass-through does not claim or occupy muster',()=>{
 const sc=nearFall('EW','east-wall');unit(sc.state,A).locationId='EWMP';unit(sc.state,A).cohesion=25;
 const r=advance(sc);assert.equal(unit(sc.state,W).locationId,'EWIP_4');
 assert.ok(!r.view.positions.find(p=>p.id==='EWMP').occupantUnitIds.includes(W));assert.equal(held(sc.state,'east-wall'),2);
});
test('all eight positions may be claimed under ordinary assault with no extra direct outer links',()=>{
 for(const sector of ['east-wall','west-wall']){
  const sc=loadScenario(),ids=sc.state.units.filter(u=>u.typeId==='wraith').slice(0,9).map(u=>u.id);
  sc.state=order(sc.state,ids,sector);
  for(let i=0;i<14&&held(sc.state,sector)>0;i++)advance(sc);
  assert.equal(held(sc.state,sector),0,sector);
 }
});
test('existing saved assault resumes from near-fall without issuing a new order or resetting the phase',t=>{
 const sc=nearFall('EW','east-wall'),dir=mkdtempSync(join(tmpdir(),'wall-completion-'));t.after(()=>rmSync(dir,{recursive:true,force:true}));
 advance(sc);
 const store=createSessionStore(dir,sc);store.checkpoint(sc);const resumed=loadScenario();Object.assign(resumed,store.recover().session);
 assert.equal(resumed.state.phase,1);
 for(let i=0;i<3;i++)advance(resumed);
 assert.equal(held(resumed.state,'east-wall'),0);assert.equal(resumed.state.phase,4);
});
test('explicit scenario localAccess remains authoritative; omitted muster link is not fabricated',()=>{
 const sc=nearFall('EW','east-wall'),routes=structuredClone(sc.config.routes);
 routes.localAccess.find(r=>r.sectorId==='east-wall').toPositionIds= ['EWIP_1','EWIP_2','EWIP_3','EWIP_5'];
 assert.ok(!localNetwork(sc.config.fortress,routes).has('EWIP_4'));
 assert.throws(()=>resolveMovementPhase(sc.state,[{kind:'local-move',unitId:W,to:'EWIP_4'}],{...sc.config,routes}),/No local movement connection/);
});

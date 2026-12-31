import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {loadScenario,projectState} from '../src/adapters/ui-state-adapter.js';
import {applyCommand} from '../src/adapters/ui-command-adapter.js';
import {resolveSiegePhase} from '../src/engine/phase-resolver.js';
import {resolveOrderedSiegePhase} from '../src/engine/persistent-orders.js';
import {resolveDashboardPhase} from '../src/adapters/ui-phase-adapter.js';
import {createSessionStore} from '../src/adapters/ui-persistence.js';
import {blessingSectors} from '../src/lib/thurible.js';
const P='HO_THP_01',Q='HO_THP_02',C='HO_CHV_01',K=Array.from({length:5},(_,i)=>'HO_BKN_0'+(i+1)),S='HO_SWM_01',M='CO_MAA_01',A='CO_ARC_01',W='EWOP_1',L='EWOP_1_APP';
const u=(s,id)=>s.units.find(x=>x.id===id);
const place=(s,ids,to)=>ids.forEach(id=>u(s,id).locationId=to);
const hero=(s,id,suspended,projectedCohesion=u(s,id).cohesion)=>applyCommand(s,{action:'hero-intervention',unitId:id,suspended,projectedCohesion,expectedPhase:s.phase});
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-8,`${a} != ${b}`);
test('non-stacking sector blessing boosts actual offensive CP, not extra troops or physical target mass',()=>{
 const {state:s,config:c}=loadScenario();place(s,[P,Q],L);place(s,[M,S],W);
 const r=resolveSiegePhase(s,[],c);near(r.melee[0].hostCP,49.5);assert.equal(r.melee[0].coalitionCP,150);
 assert.deepEqual(r.discovered.melee[0].host,[S]);
 assert.equal(u(r.state,P).cohesion,100);
 assert.equal(r.state.events.filter(e=>e.kind==='thurible-blessing').length,1);
 place(s,[S],L);place(s,[A],W);
 const ext=resolveSiegePhase(s,[],c);
 near(ext.exterior[0].exposedMass,85);
});
test('blessing source moves, is interrupted by heroic intervention or death, cannot buff another sector or reserve',()=>{
 let {state:s,config:c}=loadScenario();place(s,[M,S],W);
 near(resolveSiegePhase(s,[],c).melee[0].hostCP,45);
 place(s,[P],'WWOP_1_APP');near(resolveSiegePhase(s,[],c).melee[0].hostCP,45);
 place(s,[P],L);s=hero(s,P,true);near(resolveSiegePhase(s,[],c).melee[0].hostCP,45);
 s=hero(s,P,false,0);near(resolveSiegePhase(s,[],c).melee[0].hostCP,45);
});
test('Priest participates in melee at own location and does not get two contributions',()=>{
 const {state:s,config:c}=loadScenario();place(s,[P,M,S],W);
 const r=resolveSiegePhase(s,[],c);near(r.melee[0].hostCP,71.5);
 assert.ok(r.melee[0].changes.some(c=>c.unitId===P));
});
test('Priest aura applies to shroud arrow damage but never gate structure',()=>{
 let {state:s,config:c}=loadScenario();place(s,[P,'HO_SHA_01'],L);place(s,[M],W);
 const r=resolveSiegePhase(s,[{kind:'shroud-arrow',unitId:'HO_SHA_01',to:M}],c);
 near(r.shroud[0].rangedCP,16.5);
 place(s,[P,'HO_SBE_01'],'GHOP_2_APP');
 const g=resolveSiegePhase(s,[{kind:'batter-gate',unitId:'HO_SBE_01',to:'GHOP_2_APP'}],c);
 assert.equal(g.state.gateIntegrity,92);
});
test('Priest deploys, fights, captures, and is eligible for heroic suspension',()=>{
 let {state:s,config:c,unitTypes}=loadScenario();
 assert.ok(projectState(s,unitTypes).units.find(u=>u.id===P).availableOrders.includes('assault-sector'));
 s=applyCommand(s,{action:'issue',faction:'host',unitIds:[P],verb:'assault-sector',targetId:'east-wall'});
 for(let i=0;i<4;i++)s=resolveOrderedSiegePhase(s,c).state;
 assert.equal(u(s,P).locationId,W);assert.equal(s.positions.find(p=>p.id===W).controller,'host');
});
test('Chevron checks only assembled physically engaged participants and local three-to-one ratio; adds threat not another CP pass',()=>{
 const {state:s,config:c}=loadScenario();place(s,[...K,C,A],W);
 const r=resolveSiegePhase(s,[],c);
 near(r.melee[0].hostCP,350);assert.equal(r.state.positions.find(p=>p.id===W).positionThreat,3);
 assert.equal(r.state.positions.find(p=>p.id===W).controller,'coalition');
 assert.equal(r.state.events.filter(e=>e.kind==='chevron-crushing-assault').length,1);
 assert.equal(r.state.positions.find(p=>p.id==='EWOP_2').positionThreat,0);
 const again=resolveSiegePhase(r.state,[],c);assert.equal(again.state.positions.find(p=>p.id===W).positionThreat,4);
 place(s,[A],'DB');place(s,[M],W);assert.equal(resolveSiegePhase(s,[],c).state.positions.find(p=>p.id===W).positionThreat,0);
});
test('Chevron cannot apply threat with separated or hero-suspended Knight or Commander',()=>{
 let {state:s,config:c}=loadScenario();place(s,[...K,C,A],W);
 place(s,[K[0]],'EWOP_2');assert.equal(resolveSiegePhase(s,[],c).state.positions.find(p=>p.id===W).positionThreat,0);
 place(s,[K[0]],W);s=hero(s,C,true);assert.equal(resolveSiegePhase(s,[],c).state.positions.find(p=>p.id===W).positionThreat,0);
 s=hero(s,C,false);s=hero(s,K[0],true);assert.equal(resolveSiegePhase(s,[],c).state.positions.find(p=>p.id===W).positionThreat,0);
});
test('real blessing appears in phase briefing; current checkpoint persists and legacy C5 appends priests once',t=>{
 const dir=mkdtempSync(join(tmpdir(),'hud-thurible-'));t.after(()=>rmSync(dir,{recursive:true,force:true}));
 const old=loadScenario();
 old.state.units=old.state.units.filter(u=>u.typeId!=='thurible-priest');
 old.config.deployment.units=old.config.deployment.units.filter(u=>u.typeId!=='thurible-priest');
 old.state.gateIntegrity=76;place(old.state,[C],L);
 createSessionStore(dir,old).checkpoint(old);
 const sc=loadScenario(),store=createSessionStore(dir,sc);Object.assign(sc,store.recover().session);
 assert.equal(sc.state.gateIntegrity,76);assert.equal(u(sc.state,C).locationId,L);assert.equal(u(sc.state,P).locationId,'HN');
 place(sc.state,[M,S],W);place(sc.state,[P],L);
 const r=resolveDashboardPhase(sc);assert.ok(r.report.briefing.entries.some(e=>e.templateId==='thurible-blessing'));
 assert.ok(r.view.thuribleBlessings.some(e=>e.sourceIds.includes(P)));Object.assign(sc,{state:r.next,lastPhase:r.report,eventFeed:r.view.eventFeed});
 store.checkpoint(sc);assert.equal(store.recover().session.state.units.length,sc.state.units.length);
});

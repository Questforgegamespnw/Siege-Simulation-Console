import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {loadScenario,projectState} from '../src/adapters/ui-state-adapter.js';
import {createSessionStore} from '../src/adapters/ui-persistence.js';
import {resolveMovementPhase} from '../src/engine/movement-resolver.js';
import {resolveSiegePhase} from '../src/engine/phase-resolver.js';
import {assaultFrontageCount} from '../src/lib/engagement.js';
import {isSingleEntity} from '../src/lib/unit-capabilities.js';
const W='HO_WRA_01',K='HO_BKN_01',S='HO_SHA_01',A='CO_MAA_01';
const swarm=[1,2,3,4].map(i=>'HO_SWM_0'+i);
const unit=(s,id)=>s.units.find(u=>u.id===id);
const set=(s,ids,p)=>ids.forEach(id=>unit(s,id).locationId=p);
test('all specialists use canonical classification even in consumers without explicit config',()=>{
 const {state,config,unitTypes}=loadScenario();
 for(const id of [W,K,S]){assert.equal(isSingleEntity(unit(state,id),config.hostTypes),true);assert.equal(isSingleEntity(unit(state,id)),true);}
 assert.equal(isSingleEntity(unit(state,swarm[0])),false);
 const view=projectState(state,unitTypes);
 assert.ok(view.units.filter(u=>[W,K,S].includes(u.id)).every(u=>u.singleEntity));
});
test('full climb and wall frontage allows specialists but not a fourth Swarmer, with no route bypass',()=>{
 let {state:s,config}=loadScenario();
 set(s,swarm.slice(0,3),'EWOP_1_CLM');set(s,[W,K,S,swarm[3]],'EWOP_1_APP');
 const step=id=>({kind:'host-step',unitId:id,to:'EWOP_1_CLM'});
 s=resolveMovementPhase(s,[W,K,S].map(step),config);
 assert.equal(assaultFrontageCount(s,'EWOP_1_CLM'),3);
 assert.throws(()=>resolveMovementPhase(s,[step(swarm[3])],config),/frontage/);
 set(s,[...swarm.slice(0,3)],'EWOP_1');set(s,[A],'EWOP_1');
 const assault=id=>({kind:'host-assault-contact',unitId:id,to:'EWOP_1'});
 s=resolveMovementPhase(s,[W,K,S].map(assault),config);
 assert.equal(assaultFrontageCount(s,'EWOP_1'),3);
 assert.throws(()=>resolveMovementPhase(s,[{kind:'host-assault-contact',unitId:swarm[3],to:'WWOP_1'}],config),/matching climb/);
});
test('a specialist can enter a full muster locally or by tunnel without displacing regular troops',()=>{
 let {state:s,config}=loadScenario();
 set(s,swarm.slice(0,2),'EWMP');set(s,[W,K,swarm[2]],'EWIP_1');set(s,[S],'DB');
 s=resolveMovementPhase(s,[{kind:'local-move',unitId:W,to:'EWMP'},{kind:'local-move',unitId:K,to:'EWMP'}],config);
 assert.equal(assaultFrontageCount(s,'EWMP'),2);
 assert.throws(()=>resolveMovementPhase(s,[{kind:'local-move',unitId:swarm[2],to:'EWMP'}],config),/capacity/);
 s=resolveMovementPhase(s,[{kind:'zone-move',unitId:S,to:'EWMP',route:'tunnel',assault:false}],config);
 s=resolveMovementPhase(s,[],config);
 assert.equal(unit(s,S).locationId,'EWMP');assert.equal(assaultFrontageCount(s,'EWMP'),2);
});
test('combined arms: 45+50+20 vs 150 with 20% leap disruption, not repeated or duplicated',()=>{
 let {state:s,config}=loadScenario();
 set(s,[A,swarm[0],K],'EWIP_1');
 s.shroudMarks=[{positionId:'EWIP_1',targetUnitId:A,markedPhase:0}];
 const r=resolveSiegePhase(s,[{kind:'wraith-leap',unitId:W,to:'EWIP_1'}],config);
 const m=r.melee.find(m=>m.clusterId==='east-wall-sector-combat');
 assert.equal(m.hostCP,115);assert.equal(m.coalitionCP,120);assert.deepEqual(m.cpMultipliers,{[A]:0.8});
 assert.equal(assaultFrontageCount(r.state,'EWIP_1'),1);
 assert.equal(new Set(m.changes.map(c=>c.unitId)).size,m.changes.length);
 const next=resolveSiegePhase(r.state,[],config);assert.equal(next.melee[0].cpMultipliers,undefined);
});
test('previous C2b checkpoint fingerprint restores, runtime units keep their IDs and locations',t=>{
 const dir=mkdtempSync(join(tmpdir(),'hud-specialists-'));t.after(()=>rmSync(dir,{recursive:true,force:true}));
 const old=loadScenario();
 for(const ts of [old.config.hostTypes.unitTypes,old.unitTypes])for(const u of ts)if(['wraith','shroud-archer'].includes(u.id))u.tags=u.tags.filter(x=>x!=='single-entity');
 unit(old.state,W).locationId='EWIP_1';
 createSessionStore(dir,old).checkpoint(old);
 const current=loadScenario();const recovered=createSessionStore(dir,current).recover().session;
 assert.deepEqual(recovered.state.units,old.state.units);
 assert.equal(isSingleEntity(unit(recovered.state,W),current.config.hostTypes),true);
});

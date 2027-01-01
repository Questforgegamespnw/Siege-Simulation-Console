import test from 'node:test';
import assert from 'node:assert/strict';
import {loadScenario,projectState} from '../src/adapters/ui-state-adapter.js';
import {applyCommand} from '../src/adapters/ui-command-adapter.js';
import {lightCoverage,applyLight,prepareLightPhase,resolveLightProfanation} from '../src/lib/light.js';
import {activeMarks} from '../src/lib/shroud.js';
import {resolveBattlefieldCombat} from '../src/engine/battlefield-combat.js';
import {resolveOrderedSiegePhase} from '../src/engine/persistent-orders.js';
import {createSessionStore} from '../src/adapters/ui-persistence.js';
import {mkdtempSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
const u=(s,id)=>s.units.find(x=>x.id===id);
const K='CO_BRZ_01',K2='CO_BRZ_02',A='CO_ARC_01';
const arm=(s,id,positionId)=>{u(s,id).locationId=positionId;};
const gm=(s,operation,positionId,duration=1)=>applyCommand(s,{action:'light-control',operation,positionId,duration,expectedPhase:s.phase});
test('mobile Keeper shines one position each side on same line, no chaining or cross-wall coverage',()=>{
 const {state:s}=loadScenario();arm(s,K,'EWIP_2');assert.deepEqual([...lightCoverage(s)],['EWIP_1','EWIP_2','EWIP_3']);
 arm(s,K2,'EWIP_3');assert.deepEqual([...lightCoverage(s)],['EWIP_1','EWIP_2','EWIP_3','EWIP_4']);
 arm(s,K,'WWOP_1');assert.ok(lightCoverage(s).has('WWOP_2'));assert.ok(!lightCoverage(s).has('WWIP_1'));
 u(s,K).cohesion=0;assert.ok(!lightCoverage(s).has('WWOP_1'));
});
test('ordinary direct combat uses existing per-type light penalty once; siege beast unaffected',()=>{
 const {state:s,config:c}=loadScenario();arm(s,K,'EWIP_2');arm(s,K2,'EWIP_3');
 const types=['swarmer','black-knight','wraith','harpy','shroud-archer','siege-beast'];
 const host=types.map(t=>s.units.find(x=>x.typeId===t));
 for(const x of host)x.locationId=x.typeId==='harpy'?'AIR:EWIP_3':'EWIP_3';
 const [cluster]=applyLight(s,[{host:host.map(x=>x.id),cpMultipliers:{[host[0].id]:1.1}}],c);
 assert.ok(Math.abs(cluster.cpMultipliers[host[0].id]-.99)<1e-8);
 assert.deepEqual(host.slice(1).map(x=>cluster.cpMultipliers[x.id]),[.85,.7,.9,.8,undefined]);
 const result=resolveBattlefieldCombat(s,c);assert.ok(result.melee.length);assert.ok(result.state.events.some(e=>e.kind==='consecrated-light'));
});
test('qualifying magic independent of mobile source, expires exactly after requested resolved phases',()=>{
 let {state:s,config:c}=loadScenario();s=gm(s,'consecrate','EWOP_2',2);
 assert.ok(lightCoverage(s).has('EWOP_1'));assert.equal(s.phase,0);
 s=resolveOrderedSiegePhase(s,c).state;assert.ok(lightCoverage(s).has('EWOP_2'));
 s=resolveOrderedSiegePhase(s,c).state;assert.ok(lightCoverage(s).has('EWOP_2'));
 s=resolveOrderedSiegePhase(s,c).state;assert.equal(lightCoverage(s).size,0);assert.ok(s.events.some(e=>e.kind==='light-cleared'));
});
test('manual extinction follows team, relight restores; reserve cannot receive position light',()=>{
 let {state:s}=loadScenario();arm(s,K,'EWIP_2');s=gm(s,'extinguish-brazier','EWIP_2');
 arm(s,K,'EWIP_4');assert.equal(lightCoverage(s).size,0);
 s=gm(s,'light-brazier','EWIP_4');assert.ok(lightCoverage(s).has('EWIP_5'));
 assert.throws(()=>gm(s,'consecrate','DB'),/defensive position/);
 assert.throws(()=>gm(s,'light-brazier','EWIP_1'),/No living/);
});
test('covered marks blocked and ranged attacks still operate at 80 percent CP',()=>{
 let {state:s,config:c}=loadScenario();
 const ar=s.units.find(x=>x.typeId==='archer'),h=s.units.find(x=>x.typeId==='shroud-archer');
 ar.locationId='EWOP_2';h.locationId='EWOP_2_APP';s.shroudMarks=[{positionId:ar.locationId,targetUnitId:ar.id,markedPhase:s.phase}];
 assert.equal(activeMarks(s).length,1);s=gm(s,'consecrate','EWOP_2');assert.equal(activeMarks(s).length,0);
 s.shroudShots=[{archerId:h.id,targetUnitId:ar.id}];
 const r=resolveBattlefieldCombat(s,c);assert.equal(r.shroud[0].rangedCP,12);assert.equal(r.state.shroudMarks.length,0);
});
test('checkpoint preserves mobile light condition and qualifying temporary light',t=>{
 const sc=loadScenario(),dir=mkdtempSync(join(tmpdir(),'hud-light-'));t.after(()=>rmSync(dir,{recursive:true,force:true}));
 arm(sc.state,K,'EWIP_2');sc.state=gm(sc.state,'extinguish-brazier','EWIP_2');sc.state=gm(sc.state,'consecrate','WWOP_2',3);
 const store=createSessionStore(dir,sc);store.checkpoint(sc);const restored=store.recover().session.state;
 assert.equal(u(restored,K).brazierExtinguished,true);assert.deepEqual([...lightCoverage(restored)],['WWOP_1','WWOP_2','WWOP_3']);
 assert.equal(projectState(restored,sc.unitTypes).light.consecratedLights[0].expiresPhase,3);
});
test('Keeper can be deployed from reserve through existing routes, with source projected only on arrival',()=>{
 let {state:s,config:c}=loadScenario();
 s=applyCommand(s,{action:'issue',faction:'coalition',unitIds:[K],verb:'reinforce',targetId:'EWIP_2'});
 for(let i=0;i<5&&u(s,K).locationId!=='EWIP_2';i++)s=resolveOrderedSiegePhase(s,c).state;
 assert.equal(u(s,K).locationId,'EWIP_2');assert.deepEqual([...lightCoverage(s)],['EWIP_1','EWIP_2','EWIP_3']);
 assert.ok(s.events.some(e=>e.kind==='brazier-lit'&&e.unitId===K));
});
test('same-phase Keeper arrival prevents Wraith leap even when leap is listed first',async()=>{
 const {resolveMovementPhase}=await import('../src/engine/movement-resolver.js');
 const {state:s,config:c}=loadScenario();const ar=s.units.find(x=>x.typeId==='archer'),w=s.units.find(x=>x.typeId==='wraith');
 ar.locationId='EWIP_2';arm(s,K,'EWMP');
 s.shroudMarks=[{positionId:ar.locationId,targetUnitId:ar.id,markedPhase:s.phase}];
 const n=resolveMovementPhase(s,[{kind:'wraith-leap',unitId:w.id,to:'EWIP_2'},{kind:'local-move',unitId:K,to:'EWIP_2'}],c);
 assert.equal(u(n,K).locationId,'EWIP_2');assert.equal(u(n,w.id).locationId,w.locationId);assert.ok(n.events.some(e=>e.kind==='wraith-leap-blocked'));
});

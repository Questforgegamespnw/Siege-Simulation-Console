import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {loadScenario} from '../src/adapters/ui-state-adapter.js';
import {createSessionStore} from '../src/adapters/ui-persistence.js';
import {resolveDashboardPhase} from '../src/adapters/ui-phase-adapter.js';
const newId='CO_SPR_06';
test('physical printout roster: 6 MAA, 6 Spearmen, 9 Archers and 10 separate Keepers',()=>{
 const sc=loadScenario();
 for(const [type,n] of Object.entries({'men-at-arms':6,spearman:6,archer:9,'brazier-keeper':10})){
  assert.equal(sc.state.units.filter(u=>u.faction==='coalition'&&u.typeId===type).length,n);
  assert.equal(sc.unitTypes.find(t=>t.id===type).plannedCount,n);
 }
 assert.equal(sc.state.units.find(u=>u.id===newId).locationId,'DB');
});
test('legacy five-spearman checkpoint appends exactly one reserve without resetting phase or cohesion',t=>{
 const old=loadScenario(),dir=mkdtempSync(join(tmpdir(),'hud-roster-'));t.after(()=>rmSync(dir,{recursive:true,force:true}));
 for(const obj of [old.state,old.config.deployment])obj.units=obj.units.filter(u=>u.id!==newId);
 for(const types of [old.config.coalitionTypes.unitTypes,old.unitTypes])for(const d of types)if(d.id==='spearman')d.plannedCount=5;
 old.state.units.find(u=>u.id==='CO_SPR_05').cohesion=63;
 const r=resolveDashboardPhase(old);Object.assign(old,{state:r.next,lastPhase:r.report,eventFeed:r.view.eventFeed});
 createSessionStore(dir,old).checkpoint(old);
 const sc=loadScenario(),store=createSessionStore(dir,sc);
 Object.assign(sc,store.recover().session);
 assert.equal(sc.state.phase,1);
 assert.equal(sc.state.units.find(u=>u.id==='CO_SPR_05').cohesion,63);
 assert.deepEqual(sc.state.units.find(u=>u.id===newId),{id:newId,faction:'coalition',typeId:'spearman',locationId:'DB',cohesion:100});
 store.checkpoint(sc);
 assert.equal(store.recover().session.state.units.filter(u=>u.id===newId).length,1);
});

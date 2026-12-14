import test from 'node:test';
import assert from 'node:assert/strict';
import {loadScenario,projectState} from '../src/adapters/ui-state-adapter.js';
import {createDashboardServer} from '../server.js';
test('UI projection preserves engine roster and starting control without mutating state',()=>{
 const {state,unitTypes}=loadScenario(), before=structuredClone(state), p=projectState(state,unitTypes);
 assert.equal(p.phase,0); assert.equal(p.units.length,154); assert.deepEqual(p.units.map(u=>u.id),state.units.map(u=>u.id));
 assert.equal(p.units.filter(u=>u.locationId==='HN').length,124);assert.equal(p.units.filter(u=>u.locationId==='DB').length,30);
 assert.equal(p.positions.filter(p=>p.countsForSectorCondition&&p.owner==='coalition'&&!p.occupantUnitIds.length).length,34);
 assert.equal(p.sectors.find(s=>s.id==='east-wall').condition,6);assert.equal(p.sectors.find(s=>s.id==='gatehouse').condition,null);assert.deepEqual(state,before);
});
test('UI projection separates broken defenders, contact and ownership',()=>{
 const {state,unitTypes}=loadScenario(); const c=state.units.find(u=>u.faction==='coalition'),h=state.units.find(u=>u.faction==='host'); c.locationId=h.locationId='EWOP_1';c.cohesion=25;
 const p=projectState(state,unitTypes).positions.find(p=>p.id==='EWOP_1');assert.equal(p.owner,'coalition');assert.equal(p.contested,true);assert.deepEqual(p.effectiveDenial,['host']);assert.deepEqual(p.occupantUnitIds,[c.id,h.id]);
});
test('HTTP routes expose state and topology and reject malformed orders and phase mutation',async()=>{
 const scenario=loadScenario(),before=structuredClone(scenario.state),server=createDashboardServer(scenario);await new Promise(r=>server.listen(0,'127.0.0.1',r));
 try{const base='http://127.0.0.1:'+server.address().port;assert.equal((await fetch(base+'/')).status,200);assert.equal((await (await fetch(base+'/api/state')).json()).units.length,154);assert.ok((await (await fetch(base+'/api/topology')).json()).macro.surfaceEdges.length);assert.equal((await fetch(base+'/api/orders',{method:'POST'})).status,415);assert.equal((await fetch(base+'/api/phase/resolve',{method:'POST'})).status,405);assert.equal((await fetch(base+'/package.json')).status,404);assert.deepEqual(scenario.state,before);}finally{await new Promise(r=>server.close(r));}
});

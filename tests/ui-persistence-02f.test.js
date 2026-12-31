import test from 'node:test';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,writeFileSync,readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createSessionStore} from '../src/adapters/ui-persistence.js';
import {loadScenario,projectState} from '../src/adapters/ui-state-adapter.js';
import {resolveDashboardPhase} from '../src/adapters/ui-phase-adapter.js';
import {applyCommand} from '../src/adapters/ui-command-adapter.js';
import {createDashboardServer} from '../server.js';
const json=x=>JSON.parse(JSON.stringify(x));
const issue=(faction,unitIds,verb,targetId)=>({action:'issue',faction,unitIds,verb,targetId});
const coalition=issue('coalition',['CO_MAA_01'],'reinforce','EWOP_1');
const host=issue('host',['HO_SWM_25','HO_SWM_26','HO_SWM_27','HO_SWM_28','HO_SWM_29','HO_SWM_30'],'assault-east-wall');
function fixture(t){
 const dir=mkdtempSync(join(tmpdir(),'hud-session-'));t.after(()=>rmSync(dir,{recursive:true,force:true}));
 const sc=loadScenario(),store=createSessionStore(dir,sc);store.checkpoint(sc);
 return {dir,sc,store};
}
function step(sc){const r=resolveDashboardPhase(sc);Object.assign(sc,{state:r.next,lastPhase:r.report,eventFeed:r.view.eventFeed});}
const fields=sc=>json({state:sc.state,lastPhase:sc.lastPhase??null,eventFeed:sc.eventFeed??[],briefingSessionId:sc.briefingSessionId});
async function withServer(sc,store,fn){
 const server=createDashboardServer(sc,{store,logger:{error(){}}});
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const base='http://127.0.0.1:'+server.address().port;
 const get=async path=>(await fetch(base+path)).json();
 const post=async(path,body)=>{const r=await fetch(base+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});return {status:r.status,body:await r.json()};};
 try{await fn(get,post);}finally{await new Promise(resolve=>server.close(resolve));}
}
test('full restart preserves transit, orders, report, event history and next phase exactly',async t=>{
 const {dir,sc,store}=fixture(t);
 await withServer(sc,store,async(get,post)=>{
  assert.equal((await post('/api/orders',coalition)).status,200);
  assert.equal((await post('/api/orders',host)).status,200);
  assert.equal((await post('/api/phase/resolve',{expectedPhase:0})).status,200);
 });
 assert.ok(sc.state.pendingOrders.length);assert.ok(sc.state.units.some(u=>u.locationId.startsWith('EN_ROUTE:')));
 assert.ok(sc.lastPhase.briefing.entries.length);
 const restarted=loadScenario(),reopened=createSessionStore(dir,restarted),recovery=reopened.recover();
 assert.equal(recovery.source,'current');Object.assign(restarted,recovery.session);
 assert.deepEqual(fields(restarted),fields(sc));
 assert.deepEqual(json(resolveDashboardPhase(restarted)),json(resolveDashboardPhase(sc)));
 await withServer(restarted,reopened,async(get,post)=>{
  assert.deepEqual(await get('/api/state'),json(projectState(sc.state,sc.unitTypes,sc.config.controlRules,sc.lastPhase,sc.eventFeed)));
  assert.equal((await post('/api/phase/resolve',{expectedPhase:1})).status,200);
 });
 assert.equal(reopened.restore('current').state.phase,2);
});
test('manual, previous and fresh restore preserve independent manual and undo checkpoints',async t=>{
 const {sc,store}=fixture(t);
 await withServer(sc,store,async(get,post)=>{
  await post('/api/orders',coalition);await post('/api/phase/resolve',{expectedPhase:0});
  const checkpoint=fields(sc),info=await get('/api/saves');
  assert.equal((await post('/api/save',{slot:'manual',revision:info.revision})).status,200);
  await post('/api/phase/resolve',{expectedPhase:1});const second=fields(sc);
  const restore=async slot=>post('/api/load',{slot,revision:(await get('/api/saves')).revision});
  assert.equal((await restore('manual')).status,200);assert.deepEqual(fields(sc),checkpoint);
  assert.deepEqual(store.restore('previous'),second);
  assert.equal((await restore('previous')).status,200);assert.deepEqual(fields(sc),second);
  assert.equal((await restore('new')).status,200);assert.equal(sc.state.phase,0);
  assert.equal(sc.lastPhase,null);assert.deepEqual(sc.eventFeed,[]);
  assert.notEqual(sc.briefingSessionId,checkpoint.briefingSessionId);
  assert.deepEqual(store.restore('manual'),checkpoint);assert.deepEqual(store.restore('previous'),second);
  assert.equal((await restore('manual')).status,200);assert.deepEqual(fields(sc),checkpoint);
 });
});
test('corruption falls back safely, does not rotate bad data over valid recovery',t=>{
 const {dir,sc,store}=fixture(t);
 sc.state=applyCommand(sc.state,coalition);store.checkpoint(sc);const before=fields(sc);
 step(sc);store.checkpoint(sc);
 writeFileSync(join(dir,'recovery.json'),'{"broken":true}');
 assert.equal(store.inspect().current.status,'invalid');assert.equal(store.recover().source,'previous');
 assert.deepEqual(store.recover().session,before);Object.assign(sc,store.recover().session);
 store.checkpoint(sc);assert.deepEqual(store.restore('previous'),before);
 writeFileSync(join(dir,'recovery.json'),'bad');writeFileSync(join(dir,'recovery.previous.json'),'bad');
 assert.throws(()=>store.recover(),/No valid checkpoint/);
});
test('configuration and checksum rejection leave checkpoints untouched',t=>{
 const {dir,sc,store}=fixture(t);
 store.saveManual(sc);const raw=readFileSync(join(dir,'manual.json'),'utf8');
 const corrupt=JSON.parse(raw);corrupt.payload.state.units[0].cohesion=10;
 writeFileSync(join(dir,'manual.json'),JSON.stringify(corrupt));
 assert.throws(()=>store.restore('manual'),/integrity/);
 const other=loadScenario();other.config.movementRules.testRevision=1;
 assert.equal(createSessionStore(dir,other).inspect().current.status,'invalid');
 assert.throws(()=>createSessionStore(dir,other).restore('current'),/different scenario/);
});
test('failed disk commits do not mutate state, stale/cross-slot requests cannot restore',async t=>{
 const {sc,store}=fixture(t),before=fields(sc);
 const broken={...store,checkpoint(){throw Error('simulated disk failure');}};
 await withServer(sc,broken,async(get,post)=>{
  assert.equal((await post('/api/orders',coalition)).status,500);
  assert.equal((await post('/api/phase/resolve',{expectedPhase:0})).status,500);
  assert.equal((await post('/api/load',{slot:'new',revision:(await get('/api/saves')).revision})).status,500);
  assert.equal((await post('/api/load',{slot:'new',revision:'stale'})).status,409);
  assert.equal((await post('/api/load',{slot:'../manual',revision:(await get('/api/saves')).revision})).status,400);
  assert.deepEqual(fields(sc),before);assert.deepEqual(store.restore('current'),before);
 });
});

test('checkpoint round trip after six contested phases retains narrative memory and combat history',t=>{
 const {dir,sc,store}=fixture(t);
 sc.state=applyCommand(sc.state,coalition);sc.state=applyCommand(sc.state,host);
 for(let i=0;i<6;i++){step(sc);store.checkpoint(sc);}
 assert.ok(sc.state.events.length);assert.ok(sc.eventFeed.length);assert.ok(sc.lastPhase.melee.length);
 const restarted=loadScenario();Object.assign(restarted,createSessionStore(dir,restarted).recover().session);
 assert.deepEqual(fields(restarted),fields(sc));
 assert.deepEqual(json(resolveDashboardPhase(restarted)),json(resolveDashboardPhase(sc)));
});
test('dashboard save/load controls use live HTTP and require confirmation before replacing state',async t=>{
 const {sc,store}=fixture(t);
 // Test the real browser script through a minimal DOM and real server.
  const nodes=new Map(),confirmations=[];let allow=true;
  const el=id=>{if(!nodes.has(id))nodes.set(id,{id,value:'',checked:false,textContent:'',innerHTML:'',scrollTop:0,disabled:false,open:false,querySelectorAll:()=>[],addEventListener(){},showModal(){this.open=true},close(){this.open=false}});return nodes.get(id);};
  const server=createDashboardServer(sc,{store,logger:{error(){}}});
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const base='http://127.0.0.1:'+server.address().port;
  try{
   await vm.runInNewContext(readFileSync(new URL('../ui/app.js',import.meta.url),'utf8'),{
    document:{getElementById:el,addEventListener(){}},console,
    window:{confirm(message){confirmations.push(message);return allow;}},
    fetch:(path,opts)=>fetch(base+path,opts),sessionStorage:{getItem(){return null},setItem(){}},location:{reload(){}}
   });
   await el('save').onclick();assert.match(el('modalBody').innerHTML,/Not yet saved/);
   await el('saveManual').onclick();assert.equal(store.inspect().manual.phase,0);
   el('resolve').onclick();await el('confirmResolve').onclick();assert.equal(el('phase').textContent,'01');
   await el('save').onclick();allow=false;await el('loadManual').onclick();assert.equal(sc.state.phase,1);
   allow=true;await el('loadManual').onclick();assert.equal(el('phase').textContent,'00');assert.equal(sc.state.phase,0);
   assert.equal(store.inspect().previous.phase,1);assert.equal(confirmations.length,2);
   await el('save').onclick();await el('loadPrevious').onclick();assert.equal(el('phase').textContent,'01');
  }finally{await new Promise(resolve=>server.close(resolve));}
});

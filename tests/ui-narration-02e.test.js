import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {loadScenario,projectState} from '../src/adapters/ui-state-adapter.js';
import {resolveDashboardPhase} from '../src/adapters/ui-phase-adapter.js';
import {buildPhaseBriefing} from '../src/adapters/ui-narration-adapter.js';
import {buildPhaseFeed} from '../src/adapters/ui-event-adapter.js';
import {applyCommand} from '../src/adapters/ui-command-adapter.js';
import {resolveOrderedSiegePhase} from '../src/engine/siege-engine.js';
import {createDashboardServer} from '../server.js';

const issue=(f,unitIds,verb,targetId)=>({action:'issue',faction:f,unitIds,verb,targetId});
const setup=()=>{const sc=loadScenario(),c=sc.state.units.find(u=>u.typeId==='men-at-arms').id,h=sc.state.units.filter(u=>u.typeId==='swarmer').slice(-6).map(u=>u.id);sc.state=applyCommand(sc.state,issue('coalition',[c],'reinforce','EWOP_1'));sc.state=applyCommand(sc.state,issue('host',h,'assault-east-wall'));return {sc,c,h};};
const step=sc=>{const r=resolveDashboardPhase(sc);Object.assign(sc,{state:r.next,lastPhase:r.report,eventFeed:r.view.eventFeed});return r;};
const blank=phase=>({phase,events:[],positions:[],cohesion:[],orders:[],melee:[]});
const entries=(b,id)=>b.entries.filter(e=>e.templateId===id);
const fixture=()=>{const sc=loadScenario(),before=projectState(sc.state,sc.unitTypes),after=structuredClone(before);return {before,after};};
function brief(report,before,after,options={}){
 report.feed=buildPhaseFeed(report,before,after);
 return buildPhaseBriefing({report,before,after,...options});
}

test('seven-phase real scenario emits deterministic, traceable grouped passages without changing engine state',()=>{
 const {sc}=setup(),briefings=[];
 for(let i=0;i<7;i++){
  const before=structuredClone(sc.state),expected=resolveOrderedSiegePhase(sc.state,sc.config).state;
  const r=resolveDashboardPhase(sc),same=resolveDashboardPhase(sc);
  assert.deepEqual(r.report.briefing,same.report.briefing);
  assert.deepEqual(r.next,expected);assert.deepEqual(sc.state,before);
  const b=r.report.briefing;briefings.push(b);
  assert.ok(b.primaryIds.length<=2);assert.equal(new Set(b.entries.map(e=>e.id)).size,b.entries.length);
  for(const e of b.entries){
   assert.ok(e.eventIds.length);assert.ok(e.eventIds.every(id=>r.report.feed.some(f=>f.id===id)));
   assert.ok(e.previousEventIds.every(id=>(sc.eventFeed??[]).some(f=>f.id===id&&f.phase===r.report.phase-1)));
   assert.ok(e.alternatives.length);assert.doesNotMatch(e.text,/\{(?:sector|positions)\}|undefined|NaN/);
  }
  Object.assign(sc,{state:r.next,lastPhase:r.report,eventFeed:r.view.eventFeed});
 }
 assert.equal(entries(briefings[0],'host-approach')[0].unitIds.length,3);
 assert.equal(entries(briefings[0],'coalition-departure').length,1);
 assert.equal(entries(briefings[1],'coalition-arrival').length,1);
 assert.equal(entries(briefings[1],'host-climb').length,1);
 assert.equal(entries(briefings[2],'host-outer-contact')[0].eventIds.length,3);
 assert.equal(entries(briefings[2],'host-claim').length,0);
 assert.equal(entries(briefings[3],'host-claim')[0].positionIds.length,2);
 assert.equal(entries(briefings[3],'host-capture-failed')[0].positionIds.length,1);
 assert.equal(entries(briefings[3],'melee').length,1);
 assert.equal(entries(briefings[4],'host-interior').length,1);
 assert.ok(entries(briefings[4],'melee-sustained')[0].previousEventIds.length);
 assert.notEqual(entries(briefings[4],'melee-sustained')[0].text,entries(briefings[5],'melee-sustained')[0].text);
});

test('intent, arrival delay, unknown events, and idle phases do not invent narration',()=>{
 const {before,after}=fixture(),r=blank(1);
 r.events=[{phase:1,kind:'capture-committed',unitId:'HO_SWM_01',positionId:'EWOP_1'},{phase:1,kind:'zone-arrival-blocked',unitId:'CO_MAA_01',to:'EWMP'},{phase:1,kind:'standing-order-blocked',unitId:'CO_MAA_01',reason:'enemy-denial'},{phase:1,kind:'future-ballista-event'}];
 assert.deepEqual(brief(r,before,after).entries,[]);
 assert.deepEqual(brief(blank(2),before,after).primaryIds,[]);
});

test('capture reads only confirmed final ownership; contact and contestation alone do not claim ground',()=>{
 const {before,after}=fixture(),r=blank(1),p=after.positions.find(x=>x.id==='EWOP_1');
 r.events=[{phase:1,kind:'assault-contact',unitId:'HO_SWM_01',positionId:p.id},{phase:1,kind:'position-claimed',unitId:'HO_SWM_01',positionId:p.id,faction:'host'}];
 assert.equal(entries(brief(r,before,after),'host-claim').length,0);
 p.owner='host';
 assert.equal(entries(brief(r,before,after),'host-claim').length,1);
 r.events=[{phase:1,kind:'assault-contact',unitId:'HO_SWM_01',positionId:p.id}];
 assert.equal(entries(brief(r,before,after),'host-claim').length,0);
 r.positions=[{id:p.id,previousOwner:'host',owner:'host',previousContested:false,contested:true,previousControlChallenge:false,controlChallenge:true}];
 assert.equal(entries(brief(r,before,after),'contested').length,1);
 assert.equal(entries(brief(r,before,after),'host-claim').length,0);
});

test('cohesion threshold and replacement narration reflect only net recorded state, not inferred death',()=>{
 const {before,after}=fixture(),r=blank(1);after.breakThreshold=40;
 const a=after.units.find(u=>u.id==='CO_MAA_01'),h=after.units.find(u=>u.id==='HO_SWM_01'),v=after.units.find(u=>u.id==='HO_SWM_02');
 a.locationId=h.locationId=v.locationId='EWOP_1';
 r.cohesion=[{unitId:a.id,before:60,after:40},{unitId:h.id,before:15,after:0},{unitId:v.id,before:35,after:50}];
 r.events=[{phase:1,kind:'swarmer-replacement',frontlineId:v.id,donorId:h.id,amount:15}];
 const b=brief(r,before,after);
 for(const id of ['coalition-broken','host-depleted','cohesion-recovered','replacement'])assert.equal(entries(b,id).length,1);
 assert.doesNotMatch(b.entries.map(e=>e.text).join(' '),/dead|slain|killed|destroyed/i);
 assert.ok(entries(b,'replacement')[0].gmContext[0].detail.includes('15'));
});

test('continuity requires same cluster and actual overlapping participants on both sides',()=>{
 const {before,after}=fixture(),r=blank(2),event={phase:2,kind:'combat-resolved',clusterId:'east-wall-sector-combat',coalitionCP:100,hostCP:45,changes:[{unitId:'CO_MAA_01',before:100,after:90},{unitId:'HO_SWM_01',before:100,after:85}]};
 r.events=[event];r.melee=[{clusterId:event.clusterId,sectorId:'east-wall'}];
 const prior={id:'1:0',phase:1,kind:'combat-resolved',facts:{clusterId:event.clusterId},unitIds:['CO_MAA_01','HO_SWM_02']};
 assert.equal(entries(brief(r,before,after,{previousFeed:[prior]}),'melee-sustained').length,0);
 prior.unitIds.push('HO_SWM_01');
 assert.equal(entries(brief(r,before,after,{previousFeed:[prior]}),'melee-sustained').length,1);
 prior.phase=0;
 assert.equal(entries(brief(r,before,after,{previousFeed:[prior]}),'melee-sustained').length,0);
});

test('HTTP and dashboard briefing interactions preserve state and tab-local acknowledgment across refresh',async()=>{
 const {sc}=setup();for(let i=0;i<4;i++)step(sc);
 const server=createDashboardServer(sc);await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const base='http://127.0.0.1:'+server.address().port,read=()=>fetch(base+'/api/state').then(r=>r.json());
 const prefs=new Map();
 const storage={getItem:k=>prefs.get(k)??null,setItem:(k,v)=>prefs.set(k,v)};
 async function app(){
  const nodes=new Map(),handlers=new Map();
  const el=id=>{if(!nodes.has(id))nodes.set(id,{id,value:['eventCategory','eventSector','eventPriority','eventPhase'].includes(id)?'all':'',checked:false,textContent:'',innerHTML:'',scrollTop:0,disabled:false,open:false,querySelectorAll:()=>[],addEventListener(){},showModal(){this.open=true},close(){this.open=false}});return nodes.get(id);};
  const ctx={document:{getElementById:el,addEventListener:(k,v)=>{if(!handlers.has(k))handlers.set(k,[]);handlers.get(k).push(v);}},console,sessionStorage:storage,fetch:(path,opts)=>fetch(base+path,opts),location:{reload(){}}};
  await vm.runInNewContext(readFileSync(new URL('../ui/app.js',import.meta.url),'utf8'),ctx);
  return {el,fire:(kind,target)=>handlers.get(kind)?.forEach(fn=>fn({target}))};
 }
 try{
  const before=await read(),b=before.lastPhase.briefing;
  let {el,fire}=await app(),e=b.entries.find(e=>b.primaryIds.includes(e.id));
  assert.ok(e);assert.match(el('narration').innerHTML,/brief-card/);assert.match(el('narrationCount').textContent,/^0\//);
  assert.doesNotMatch(el('narration').innerHTML,/GM context/);
  el('brief').onclick();assert.match(el('modalTitle').textContent,/Narrative briefing/);
  assert.match(el('modalBody').innerHTML,/Additional eligible descriptions/);
  fire('change',{dataset:{briefAck:e.id},checked:true});
  assert.match(el('narrationCount').textContent,/^1\//);
  fire('click',{closest:selector=>selector==='[data-brief-alt]'?{dataset:{briefAlt:e.id}}:null});
  assert.ok(el('modalBody').innerHTML.includes('Alternative 2/2'));
  el('briefContext').checked=true;el('briefContext').onchange();
  assert.match(el('modalBody').innerHTML,/GM context/);
  assert.deepEqual(await read(),before);
  ({el,fire}=await app());assert.match(el('narrationCount').textContent,/^1\//);
  assert.match(el('narration').innerHTML,/acknowledged/);
  fire('change',{dataset:{briefAck:e.id},checked:false});assert.match(el('narrationCount').textContent,/^0\//);
  el('resolve').onclick();await el('confirmResolve').onclick();assert.equal(el('phase').textContent,'05');
  assert.match(el('narrationCount').textContent,/^0\//);el('phaseBrief').onclick();assert.match(el('modalTitle').textContent,/Phase 5 · Narrative briefing/);
  assert.equal((await read()).lastPhase.briefing.phase,5);
 }finally{await new Promise(r=>server.close(r));}
});

test('ranged narration needs recorded archer fire with nonzero CP and actual targets, and variants are deterministic',()=>{
 const {before,after}=fixture(),r=blank(1);
 const archer=after.units.find(u=>u.typeId==='archer'),host=after.units.find(u=>u.typeId==='swarmer');
 const fire={phase:1,kind:'exterior-fire',sectorId:'east-wall',archerIds:[archer.id],targetIds:[host.id],rangedCP:0,exposedMass:45,changes:[]};
 r.events=[fire];
 assert.equal(entries(brief(r,before,after),'exterior-fire').length,0);
 fire.rangedCP=10;
 const b=brief(r,before,after);
 assert.equal(entries(b,'exterior-fire').length,1);
 const c=brief(r,before,after,{memory:b.memory});
 assert.notEqual(c.entries[0].text,b.entries[0].text);
 assert.deepEqual(brief(r,before,after,{memory:b.memory}),c);
 fire.targetIds=[];
 assert.equal(entries(brief(r,before,after),'exterior-fire').length,0);
});

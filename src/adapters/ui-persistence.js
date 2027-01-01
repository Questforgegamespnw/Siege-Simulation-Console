import {lightPosition,isKeeper} from "../lib/light.js";
import {freshDawnstone,hasDawnstone,dawnstonePositions,canObjectiveVerb} from '../lib/dawnstone.js';
import {isThuriblePriest} from '../lib/thurible.js';
import {isSiegeBeast,gateSlotOwner} from '../lib/gate.js';
import {canHeroIntervene,canHeroSuspend} from '../lib/hero-intervention.js';
import {isBallista,validBoltAnchor} from '../lib/ballista.js';
import {isWraith,validMark} from '../lib/shroud.js';
import {isAirborne,airAnchor,canUseAirAnchor} from '../lib/flight.js';
// Durable local session boundary. The simulation remains authoritative in memory.
import {createHash,randomUUID} from 'node:crypto';
import {mkdirSync,readFileSync,writeFileSync,openSync,fsyncSync,closeSync,renameSync,unlinkSync} from 'node:fs';
import {join} from 'node:path';
import {createInitialState} from '../engine/state.js';

const format='hold-until-dawn-session', version=1;
const files={current:'recovery.json',previous:'recovery.previous.json',manual:'manual.json'};
const digest=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const object=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const requireThat=(condition,message)=>{if(!condition)throw Error(message);};
const fingerprint=sc=>digest({config:sc.config,topology:sc.topology,unitTypes:sc.unitTypes});
// v0.3B activates the already documented 15 CP aggregate Shroud Archer.
// A legacy save stores no archetype stats in runtime state: accept only the
// fingerprint of the identical configuration with that one CP field unset.
// v0.3C1 additionally accepts the exact pre-flight modifier configuration.
function withoutBallistaRoster(value){
 const legacy=structuredClone(value);
 legacy.config.deployment.units=legacy.config.deployment.units.filter(u=>!isBallista(u));
 for(const types of [legacy.config.hostTypes?.unitTypes,legacy.unitTypes])
  for(const t of types??[])if(t.id==='shroud-ballista'){delete t.batterySize;delete t.plannedBatteryCount;delete t.conditionMode;}
 return legacy;
}
function compatibleVariant(value,saved){
 if(compatibleVariantBase(value,saved))return true;
 const old=structuredClone(value);
 for(const types of [old.config.coalitionTypes?.unitTypes,old.unitTypes])for(const t of types??[])if(t.id==="brazier-keeper"){t.baseAR=null;t.notes="10 CP only if directly attacked; AR TBD";}
 return compatibleVariantBase(old,saved);
}
function compatibleVariantBase(value,saved){
 if(saved===digest(value))return true;
 const legacy=structuredClone(value);
 for(const types of [legacy.config.hostTypes?.unitTypes,legacy.unitTypes])
  for(const t of types??[])if(['wraith','shroud-archer'].includes(t.id))t.tags=t.tags.filter(tag=>tag!=='single-entity');
 if(saved===digest(legacy))return true;
 return compatibleEarlierFingerprint(structuredClone(value),saved)||compatibleEarlierFingerprint(legacy,saved);
}
function compatibleFingerprint(sc,saved){
 const current={config:sc.config,topology:sc.topology,unitTypes:sc.unitTypes};
 // Exact combinations, not a general bypass of configuration identity.
 for(const spear of [false,true])for(const priests of [false,true])for(const gate of [false,true])for(const ballista of [false,true]){
  let variant=structuredClone(current);
  if(spear){
   variant.config.deployment.units=variant.config.deployment.units.filter(u=>u.id!=='CO_SPR_06');
   for(const types of [variant.config.coalitionTypes?.unitTypes,variant.unitTypes])
    for(const t of types??[])if(t.id==='spearman')t.plannedCount=5;
  }
  if(priests)variant.config.deployment.units=variant.config.deployment.units.filter(u=>!isThuriblePriest(u));
  if(gate){
   variant.config.deployment.units=variant.config.deployment.units.filter(u=>!isSiegeBeast(u));
   for(const topology of [variant.config.hostTopology,variant.topology.host])topology.edges=topology.edges.filter(e=>e.kind!=='gate-breach');
  }
  if(ballista)variant=withoutBallistaRoster(variant);
  if(compatibleVariant(variant,saved))return {priests,gate,ballista,spear};
 }
 return null;
}
function compatibleEarlierFingerprint(legacy,saved){
 const modifierRules=structuredClone(legacy.config.modifierRules);
 if(legacy.config.modifierRules?.groundedHarpyCPMultiplier===0.7){
  delete legacy.config.modifierRules.groundedHarpyCPMultiplier;
  if(saved===digest(legacy))return true;
 }
 const a=legacy.config.hostTypes?.unitTypes?.find(t=>t.id==='shroud-archer');
 const b=legacy.unitTypes?.find(t=>t.id==='shroud-archer');
 if(a?.baseCP!==15||b?.baseCP!==15)return false;
 a.baseCP=null;b.baseCP=null;
 if(saved===digest(legacy))return true;
 const oldArcherOnly=structuredClone(legacy);
 oldArcherOnly.config.modifierRules=modifierRules;
 return saved===digest(oldArcherOnly);
}
export function freshSession(sc){
 return {state:createInitialState(sc.config),lastPhase:null,eventFeed:[],briefingSessionId:randomUUID()};
}
function validate(payload,sc){
 requireThat(object(payload)&&payload.format===format&&payload.version===version,'Unsupported save format/version');
 const compatibility=compatibleFingerprint(sc,payload.scenarioFingerprint);
 requireThat(compatibility,'Save belongs to a different scenario/rules configuration');
 requireThat(typeof payload.savedAt==='string'&&Number.isFinite(Date.parse(payload.savedAt)),'Invalid checkpoint timestamp');
 const {state:s,lastPhase:p,eventFeed:f,briefingSessionId:id}=payload;
 requireThat(object(s)&&Number.isInteger(s.phase)&&s.phase>=0,'Invalid saved phase');
 for(const k of ['sectors','positions','units','hostNodes','hostNodeContested','routes','pendingOrders','events'])
  requireThat(Array.isArray(s[k]),'Missing or invalid state.'+k);
 for(const k of ['companyOverrides','commandBlockages'])
  requireThat(s[k]===undefined||object(s[k]),'Invalid state.'+k);
 requireThat(s.standingOrders===undefined||Array.isArray(s.standingOrders),'Invalid standing orders');
 const initial=createInitialState(sc.config);
 const missing=u=>(compatibility.spear&&u.id==="CO_SPR_06")||(compatibility.ballista&&isBallista(u))||(compatibility.gate&&isSiegeBeast(u))||(compatibility.priests&&isThuriblePriest(u));
 if(compatibility.ballista||compatibility.gate||compatibility.priests||compatibility.spear){
  const oldIds=new Set(initial.units.filter(u=>!missing(u)).map(u=>u.id));
  requireThat(s.units.length===oldIds.size&&s.units.every(u=>oldIds.delete(u.id)),'Invalid legacy unit identities');
  s.units.push(...initial.units.filter(missing));
 }
 s.gateIntegrity??=initial.gateIntegrity;
 requireThat(Number.isFinite(s.gateIntegrity)&&s.gateIntegrity>=0&&s.gateIntegrity<=100,'Invalid gate integrity');
 requireThat(s.gateAttackerId===undefined||!!gateSlotOwner(s),'Invalid gate attack slot');
 requireThat(s.boltAnchors===undefined||(Array.isArray(s.boltAnchors)&&s.boltAnchors.every(a=>object(a)&&validBoltAnchor(s,a))&&new Set(s.boltAnchors.map(a=>a.positionId)).size===s.boltAnchors.length),'Invalid Ballista bolt anchors');
 for(const k of ['units','positions','hostNodes','sectors']){
  const ids=new Set(initial[k].map(x=>x.id));
  requireThat(s[k].length===ids.size&&s[k].every(x=>object(x)&&ids.delete(x.id)),'Invalid saved '+k+' identities');
 }
 if(hasDawnstone(s)){
  s.dawnstone??=freshDawnstone();
  const d=s.dawnstone,ids=new Set(dawnstonePositions(s).map(p=>p.id));
  requireThat(object(d)&&Array.isArray(d.wardProfanedIds)&&new Set(d.wardProfanedIds).size===d.wardProfanedIds.length&&d.wardProfanedIds.every(id=>ids.has(id)),'Invalid Dawnstone wards');
  for(const flag of ['baseDamaged','baseDisabled','networkDisrupted','corrupted'])requireThat(typeof d[flag]==='boolean','Invalid Dawnstone '+flag);
  for(const [key,verb] of [['corruption','corrupt-dawnstone'],['demolition','damage-dawnstone']]){
   const t=d[key];
   requireThat(t===null||(object(t)&&Number.isInteger(t.progress)&&t.progress>0&&ids.has(t.positionId)&&canObjectiveVerb(s.units.find(u=>u.id===t.unitId),verb)),'Invalid Dawnstone work tracker');
  }
  requireThat(Array.isArray(d.history)&&d.history.every(e=>object(e)&&Number.isInteger(e.phase)&&e.phase>=0&&e.phase<=s.phase&&typeof e.kind==='string'&&e.kind.startsWith('dawnstone-')),'Invalid Dawnstone history');
  requireThat(d.outcome===null||(object(d.outcome)&&Number.isInteger(d.outcome.phase)&&d.outcome.phase>=0&&d.outcome.phase<=s.phase&&((d.outcome.winner==='coalition'&&d.outcome.reason==='golden-barrier'&&!d.corrupted&&!d.baseDisabled&&!d.networkDisrupted)||(d.outcome.winner==='host'&&((d.outcome.reason==='corrupted'&&d.corrupted)||(d.outcome.reason==='base-disabled'&&d.baseDisabled)||(d.outcome.reason==='network-disrupted'&&d.networkDisrupted))))),'Invalid Dawnstone outcome');
  requireThat(!d.baseDisabled||d.baseDamaged,'Invalid Dawnstone structural state');
  requireThat(!(d.corrupted||d.baseDisabled||d.networkDisrupted)||d.outcome?.winner==='host','Invalid Dawnstone failure state');
 }
 s.consecratedLights??=[];
 requireThat(Array.isArray(s.consecratedLights)&&s.consecratedLights.every(b=>object(b)&&lightPosition(s,b.positionId)&&Number.isInteger(b.expiresPhase)&&b.expiresPhase>=s.phase&&b.expiresPhase<=s.phase+100)&&new Set(s.consecratedLights.map(b=>b.positionId)).size===s.consecratedLights.length,"Invalid saved consecrated lights");
 const locations=new Set([...s.positions,...s.hostNodes].map(x=>x.id));
 const units=new Map(s.units.map(u=>[u.id,u]));
 for(const u of s.units){
  const original=initial.units.find(x=>x.id===u.id);
  requireThat(u.typeId===original.typeId&&u.faction===original.faction&&Number.isFinite(u.cohesion)&&u.cohesion>=0&&u.cohesion<=100,'Invalid saved company '+u.id);
  requireThat(u.brazierExtinguished===undefined||(isKeeper(u)&&u.brazierExtinguished===true),'Invalid brazier condition');
  requireThat(u.heroSuspended===undefined||(canHeroSuspend(u)&&u.heroSuspended===true),'Invalid hero suspension');
  requireThat(u.heroCPReductionPercent===undefined||(canHeroIntervene(u)&&!canHeroSuspend(u)&&Number.isFinite(u.heroCPReductionPercent)&&u.heroCPReductionPercent>0&&u.heroCPReductionPercent<=99),'Invalid heroic CP reduction');
  requireThat(u.pendingHeroCohesion===undefined||(canHeroIntervene(u)&&Number.isFinite(u.pendingHeroCohesion)&&u.pendingHeroCohesion>=0&&u.pendingHeroCohesion<=100),'Invalid queued heroic cohesion');
  requireThat(u.leapEntryPositionId===undefined||(isWraith(u)&&u.leapEntryPositionId===u.locationId&&s.positions.some(p=>p.id===u.locationId&&['outer','inner','single'].includes(p.zone))),'Invalid Wraith leap footprint');
  requireThat(locations.has(u.locationId)||(isAirborne(u)&&canUseAirAnchor(s,airAnchor(u)))||(u.locationId==='EN_ROUTE:'+u.id&&s.pendingOrders.some(o=>o.unitId===u.id)),'Invalid company location '+u.id);
 }
 requireThat(s.shroudMarks===undefined||(Array.isArray(s.shroudMarks)&&s.shroudMarks.every(m=>object(m)&&validMark(s,m))&&new Set(s.shroudMarks.map(m=>m.targetUnitId)).size===s.shroudMarks.length),'Invalid Shroud marks');
 for(const o of s.pendingOrders)requireThat(object(o)&&units.has(o.unitId)&&locations.has(o.from)&&locations.has(o.to)&&Number.isInteger(o.arrivalPhase)&&o.arrivalPhase>s.phase,'Invalid pending movement');
 for(const o of s.standingOrders??[]){
  requireThat(object(o)&&typeof o.id==='string'&&Array.isArray(o.unitIds)&&o.unitIds.every(u=>units.get(u)?.faction===o.faction),'Invalid saved assignment');
  if(o.deploymentMode==='formation'){
   const anchor=s.positions.find(p=>p.id===o.targetId);
   requireThat(o.verb==='reinforce'&&o.faction==='coalition'&&object(o.formationTargets)&&!!anchor,'Invalid formation assignment');
   for(const [id,to] of Object.entries(o.formationTargets)){
    const p=s.positions.find(p=>p.id===to);
    requireThat(o.unitIds.includes(id)&&p?.sectorId===anchor.sectorId&&p.zone===anchor.zone,'Invalid formation slot');
   }
  }
 }
 requireThat(typeof id==='string'&&id.length>0&&Array.isArray(f)&&f.every(e=>object(e)&&Number.isInteger(e.phase)&&e.phase<=s.phase),'Invalid event history or briefing session');
 if(s.phase===0)requireThat(p===null&&f.length===0,'Invalid initial briefing');
 else {
  requireThat(object(p)&&p.phase===s.phase,'Latest phase report does not match state');
  for(const k of ['events','movement','cohesion','positions','orders','blockages','melee','exterior','feed'])requireThat(Array.isArray(p[k]),'Invalid phase report.'+k);
  requireThat(object(p.briefing)&&p.briefing.phase===s.phase&&p.briefing.sessionId===id&&Array.isArray(p.briefing.entries)&&Array.isArray(p.briefing.primaryIds)&&object(p.briefing.memory),'Invalid narrative briefing');
  requireThat(digest(f.filter(e=>e.phase===s.phase))===digest(p.feed),'Latest phase event history mismatch');
 }
 return {state:s,lastPhase:p,eventFeed:f,briefingSessionId:id};
}
export function createSessionStore(directory,sc){
 mkdirSync(directory,{recursive:true});
 function read(slot){
  requireThat(Object.hasOwn(files,slot),'Unknown checkpoint');
  let raw;
  try{raw=readFileSync(join(directory,files[slot]),'utf8');}
  catch(e){if(e.code==='ENOENT')return {status:'missing'};return {status:'invalid',error:e.message};}
  try{
   const envelope=JSON.parse(raw);
   requireThat(object(envelope)&&object(envelope.payload)&&envelope.checksum===digest(envelope.payload),'Checkpoint integrity check failed');
   const restored=validate(envelope.payload,sc);
   return {status:'ready',phase:restored.state.phase,savedAt:envelope.payload.savedAt,restored,raw};
  }catch(e){return {status:'invalid',error:e.message};}
 }
 function atomicWrite(slot,raw){
  const target=join(directory,files[slot]),tmp=target+'.'+randomUUID()+'.tmp';
  try{
   const fd=openSync(tmp,'wx',0o600);
   try{writeFileSync(fd,raw,'utf8');fsyncSync(fd);}finally{closeSync(fd);}
   renameSync(tmp,target);
  }finally{try{unlinkSync(tmp);}catch(e){if(e.code!=='ENOENT')throw e;}}
 }
 function encode(session){
  // Serialize first, so verification uses the exact persisted JSON representation.
  const payload=JSON.parse(JSON.stringify({format,version,scenarioFingerprint:fingerprint(sc),savedAt:new Date().toISOString(),
   state:session.state,lastPhase:session.lastPhase??null,eventFeed:session.eventFeed??[],briefingSessionId:session.briefingSessionId}));
  validate(payload,sc);
  return JSON.stringify({checksum:digest(payload),payload},null,2)+'\n';
 }
 return {
  inspect(){return Object.fromEntries(Object.keys(files).map(slot=>{const {raw,restored,...meta}=read(slot);return [slot,meta];}));},
  restore(slot){const result=read(slot);requireThat(result.status==='ready',result.error??'Checkpoint does not exist');return result.restored;},
  checkpoint(session){
   const raw=encode(session),prior=read('current');
   if(prior.status==='ready')atomicWrite('previous',prior.raw);
   atomicWrite('current',raw);
  },
  saveManual(session){atomicWrite('manual',encode(session));},
  recover(){
   const current=read('current'),previous=read('previous');
   if(current.status==='ready')return {source:'current',session:current.restored};
   if(previous.status==='ready')return {source:'previous',session:previous.restored};
   // A surviving manual checkpoint is a safe recovery fallback, not a silent reset.
   const manual=read('manual');
   if(manual.status==='ready')return {source:'manual',session:manual.restored};
   if([current,previous,manual].some(x=>x.status==='invalid'))throw Error('No valid checkpoint. Preserve the save directory and inspect recovery files before starting a new session.');
   return {source:'new',session:freshSession(sc)};
  }
 };
}

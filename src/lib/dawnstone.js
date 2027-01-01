import {defaultDawnstoneRules as rules} from '../config/rules.js';
import {isHeroSuspended} from './hero-intervention.js';
import {isThuriblePriest,isThuribleCommander} from './thurible.js';
import {isSiegeBeast} from './gate.js';
import {securedHostPosition} from './position-state.js';
export const dawnstoneVerbs=new Set(['profane-ward','corrupt-dawnstone','damage-dawnstone']);
export const dawnstonePositions=s=>(s.positions??[]).filter(p=>p.sectorId===rules.sectorId&&p.zone==='single');
export const hasDawnstone=s=>dawnstonePositions(s).length>0;
export const freshDawnstone=()=>({wardProfanedIds:[],corruption:null,demolition:null,baseDamaged:false,baseDisabled:false,networkDisrupted:false,corrupted:false,outcome:null,history:[]});
export const dawnstoneState=s=>s.dawnstone??freshDawnstone();
export const objectiveFinished=s=>!!s.dawnstone?.outcome;
export const canObjectiveVerb=(u,verb)=>verb==='profane-ward'?(isThuriblePriest(u)||isThuribleCommander(u)):verb==='corrupt-dawnstone'?isThuribleCommander(u):verb==='damage-dawnstone'&&isSiegeBeast(u);
export function canWorkObjective(s,u,verb,to){
 return canObjectiveVerb(u,verb)&&u.cohesion>0&&!isHeroSuspended(u)&&u.locationId===to&&dawnstonePositions(s).some(p=>p.id===to)&&securedHostPosition(s,to)&&!objectiveFinished(s);
}
export function dawnstoneView(s){
 if(!hasDawnstone(s))return null;
 const d=dawnstoneState(s);
 return {...structuredClone(d),corruptionPhases:rules.corruptionPhases,baseDemolitionPhases:rules.baseDemolitionPhases,sunrisePhase:rules.sunrisePhase};
}
function log(s,kind,facts={}){
 const e={phase:s.phase,kind,sectorId:rules.sectorId,...facts};
 s.dawnstone.history.push(e);s.events??=[];s.events.push(e);
}
function finish(s,winner,reason){
 if(s.dawnstone.outcome)return;
 s.dawnstone.outcome={winner,reason,phase:s.phase};
 log(s,winner==='coalition'?'dawnstone-activated':'dawnstone-failed',{winner,reason});
}
function firstLight(s){
 const d=s.dawnstone;
 if(d.corrupted||d.baseDisabled||d.networkDisrupted)finish(s,'host',d.corrupted?'corrupted':d.baseDisabled?'base-disabled':'network-disrupted');
 else finish(s,'coalition','golden-barrier');
}
export function adjudicateDawnstone(s,{operation,expectedPhase}){
 if(expectedPhase!==s.phase)throw Error('Phase changed; refresh before adjudicating Dawnstone');
 if(!hasDawnstone(s)||objectiveFinished(s))throw Error('Dawnstone is absent or objective already resolved');
 if(!['sunrise','base-disabled','network-disrupted'].includes(operation))throw Error('Unknown Dawnstone operation');
 const next=structuredClone(s);next.dawnstone??=freshDawnstone();
 if(operation==='sunrise')firstLight(next);
 else if(operation==='base-disabled'){
  // GM may adjudicate a successful tactical attack rather than a second HP track.
  next.dawnstone.baseDamaged=true;next.dawnstone.baseDisabled=true;finish(next,'host','base-disabled');
 }else{next.dawnstone.networkDisrupted=true;finish(next,'host','network-disrupted');}
 return next;
}
export function objectiveOrderComplete(s,o){
 const d=dawnstoneState(s);
 if(d.outcome)return true;
 if(o.verb==='profane-ward')return d.wardProfanedIds.includes(o.targetId);
 if(o.verb==='corrupt-dawnstone')return d.corrupted;
 return d.baseDamaged&&rules.baseDemolitionPhases===null||d.baseDisabled;
}
/** Check the same actual post-movement snapshot as combat, then commit before
 * dawn evaluation. New arrivals cannot act until their following phase. */
export function resolveDawnstonePhase(moved,next){
 if(!hasDawnstone(moved))return;
 const d=next.dawnstone??=freshDawnstone();
 const actions=moved.dawnstoneActions??[];delete next.dawnstoneActions;
 if(d.outcome)return;
 const standing=(s,track,verb)=>(s.standingOrders??[]).some(o=>o.status==='active'&&o.verb===verb&&o.targetId===track.positionId&&o.unitIds.includes(track.unitId));
 // Keep interrupted progress only while the same actor maintains the secured
 // assigned position. Hero suspension pauses corruption. Demolition needs
 // consecutive eligible work phases by the same beast; interruption resets it.
 for(const [key,verb] of [['corruption','corrupt-dawnstone'],['demolition','damage-dawnstone']]){
  const t=d[key];if(!t)continue;
  const actor=moved.units.find(u=>u.id===t.unitId);
  const works=actions.some(a=>a.unitId===t.unitId&&a.kind===verb&&a.to===t.positionId&&canWorkObjective(moved,actor,verb,t.positionId));
  if(!actor||actor.cohesion<=0||actor.locationId!==t.positionId||!securedHostPosition(moved,t.positionId)||(!standing(moved,t,verb)&&!works)||(key==='demolition'&&rules.baseDemolitionPhases!==null&&!works)){
   d[key]=null;log(next,'dawnstone-work-reset',{unitId:t.unitId,positionId:t.positionId,verb});
  }
 }
 for(const a of actions){
  const u=moved.units.find(u=>u.id===a.unitId);
  if(!canWorkObjective(moved,u,a.kind,a.to))continue;
  if(a.kind==='profane-ward'){
   if(!d.wardProfanedIds.includes(a.to)){d.wardProfanedIds.push(a.to);log(next,'dawnstone-ward-profaned',{unitId:u.id,positionId:a.to});}
  }else if(a.kind==='corrupt-dawnstone'&&!d.corrupted){
   const t=d.corruption??={unitId:u.id,positionId:a.to,progress:0};
   if(t.unitId!==u.id||t.positionId!==a.to)continue;
   t.progress=Math.min(rules.corruptionPhases,t.progress+1);log(next,'dawnstone-corruption-progress',{unitId:u.id,positionId:a.to,progress:t.progress,required:rules.corruptionPhases});
   if(t.progress>=rules.corruptionPhases){d.corrupted=true;finish(next,'host','corrupted');}
  }else if(a.kind==='damage-dawnstone'&&!d.baseDisabled){
   const t=d.demolition??={unitId:u.id,positionId:a.to,progress:0};
   if(t.unitId!==u.id||t.positionId!==a.to)continue;
   t.progress++;d.baseDamaged=true;
   log(next,'dawnstone-base-damaged',{unitId:u.id,positionId:a.to,progress:t.progress,required:rules.baseDemolitionPhases});
   if(rules.baseDemolitionPhases!==null&&t.progress>=rules.baseDemolitionPhases){d.baseDisabled=true;finish(next,'host','base-disabled');}
  }
  if(d.outcome)break;
 }
 if(!d.outcome&&rules.sunrisePhase!==null&&next.phase>=rules.sunrisePhase)firstLight(next);
}

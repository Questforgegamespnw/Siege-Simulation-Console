import {defaultRules} from '../config/rules.js';
import {surfacePosition,airAnchor} from './flight.js';

export const isKeeper=u=>u?.faction==='coalition'&&u.typeId==='brazier-keeper';
export const lightPosition=(s,id)=>s.positions?.find(p=>p.id===id&&surfacePosition(p));
const activeKeepers=s=>(s.units??[]).filter(u=>isKeeper(u)&&u.cohesion>0&&!u.brazierExtinguished&&lightPosition(s,u.locationId));
function sources(s){return activeKeepers(s).map(u=>({positionId:u.locationId,unitId:u.id,lit:true}));}
export function lightCoverage(s,_routes,phase=s.phase){
 const covered=new Set();
 const all=[...sources(s),...(s.consecratedLights??[]).filter(l=>l.expiresPhase>=phase)];
 for(const {positionId} of all){
  const p=lightPosition(s,positionId);if(!p)continue;
  // Light follows physical neighbors on the same defensive line, not the
  // movement network's all-to-all outer/inner connections or relay chains.
  const line=s.positions.filter(q=>q.sectorId===p.sectorId&&q.zone===p.zone);
  const i=line.findIndex(q=>q.id===p.id);
  for(const q of line.slice(Math.max(0,i-1),i+2))covered.add(q.id);
 }
 return covered;
}
export function lightMultiplier(typeId,rules=defaultRules.modifiers){
 return 1+(rules.brazierLightHostCPDebuffs?.[typeId.replaceAll('-','_')]??0);
}
export function applyLight(state,clusters,config,covered=lightCoverage(state,config.routes)){
 const units=new Map(state.units.map(u=>[u.id,u]));
 return clusters.map(c=>{
  const multipliers={...c.cpMultipliers},affected=[];
  for(const id of c.host){
   const u=units.get(id),m=lightMultiplier(u.typeId,config.modifierRules);
   if(m===1||!covered.has(airAnchor(u)??u.locationId))continue;
   multipliers[id]=(multipliers[id]??1)*m;affected.push(id);
  }
  return affected.length?{...c,cpMultipliers:multipliers,lightAffectedIds:affected}:c;
 });
}
function logSourceChanges(before,next){
 const old=new Map(sources(before).map(b=>[b.unitId,b.positionId])),now=new Map(sources(next).map(b=>[b.unitId,b.positionId]));
 for(const [unitId,positionId] of old)if(now.get(unitId)!==positionId)next.events.push({phase:next.phase,kind:'brazier-extinguished',unitId,positionId,reason:now.has(unitId)?'keeper-relocated':'keeper-unavailable'});
 for(const [unitId,positionId] of now)if(old.get(unitId)!==positionId)next.events.push({phase:next.phase,kind:'brazier-lit',unitId,positionId,reason:'keeper-deployed'});
}
export function prepareLightPhase(before,moved){
 moved.consecratedLights??=[];
 for(const l of moved.consecratedLights)if(l.expiresPhase<moved.phase)moved.events.push({phase:moved.phase,kind:'light-cleared',positionId:l.positionId,reason:'duration-elapsed'});
 moved.consecratedLights=moved.consecratedLights.filter(l=>l.expiresPhase>=moved.phase);
 logSourceChanges(before,moved);
 return moved;
}
export function resolveLightProfanation(before,next){
 for(const id of next.dawnstone?.wardProfanedIds??[])if(!before.dawnstone?.wardProfanedIds.includes(id)){
  for(const u of activeKeepers(next).filter(u=>u.locationId===id))u.brazierExtinguished=true;
 }
 logSourceChanges(before,next);
}
export function adjudicateLight(s,c){
 if(c.expectedPhase!==s.phase)throw Error('Phase changed; refresh before adjusting light');
 if(s.dawnstone?.outcome)throw Error('Siege objective resolved');
 if(!lightPosition(s,c.positionId))throw Error('Select a defensive position');
 const next=structuredClone(s),id=c.positionId;
 next.consecratedLights??=[];
 switch(c.operation){
  case 'light-brazier':case 'extinguish-brazier':{
   const teams=next.units.filter(u=>isKeeper(u)&&u.cohesion>0&&u.locationId===id);
   if(!teams.length)throw Error('No living Brazier Keeper team at this position');
   for(const u of teams){
    if(c.operation==='light-brazier')delete u.brazierExtinguished;
    else u.brazierExtinguished=true;
   }
   logSourceChanges(s,next);break;
  }
  case 'consecrate':
   if(!Number.isInteger(c.duration)||c.duration<1||c.duration>100)throw Error('Duration must be 1–100 siege phases');
   next.consecratedLights=next.consecratedLights.filter(l=>l.positionId!==id);
   next.consecratedLights.push({positionId:id,expiresPhase:s.phase+c.duration});
   next.events.push({phase:s.phase,kind:'light-consecrated',positionId:id,expiresPhase:s.phase+c.duration});break;
  case 'clear-consecration':
   next.consecratedLights=next.consecratedLights.filter(l=>l.positionId!==id);
   next.events.push({phase:s.phase,kind:'light-cleared',positionId:id});break;
  default:throw Error('Unknown light operation');
 }
 const covered=lightCoverage(next);
 next.shroudMarks=(next.shroudMarks??[]).filter(m=>!covered.has(m.positionId));
 return next;
}
export function lightView(s){
 return {braziers:sources(s),consecratedLights:structuredClone((s.consecratedLights??[]).filter(l=>l.expiresPhase>=s.phase)),coveredPositionIds:[...lightCoverage(s)]};
}

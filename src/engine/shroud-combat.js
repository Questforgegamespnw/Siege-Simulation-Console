import {lightMultiplier,lightCoverage} from "../lib/light.js";
import {isHeroSuspended} from '../lib/hero-intervention.js';
import {canFireShroudArrow,targetPosition,leapRules} from '../lib/shroud.js';
import {effectiveCP} from '../lib/combat.js';
import {rangedBaseLoss} from '../lib/ranged-fire.js';
import {applyAttrition} from '../lib/attrition.js';
import {defaultRules} from '../config/rules.js';

export function resolveShroudFire(state,config,discovered,blessings=[],covered=lightCoverage(state,config.routes)){
 const units=new Map(state.units.map(u=>[u.id,u]));
 const defs=new Map([...config.coalitionTypes.unitTypes,...config.hostTypes.unitTypes].map(t=>[t.id,t]));
 const rules={combat:config.combatRules??defaultRules.combat,modifiers:config.modifierRules??defaultRules.modifiers};
 const meleeUnits=new Set(discovered.melee.flatMap(c=>[...c.coalition,...c.host]));
 const archerIds=new Set(),groups=new Map(),events=[];
 for(const shot of state.shroudShots??[]){
  const archer=units.get(shot.archerId),target=units.get(shot.targetUnitId);
  if(archerIds.has(shot.archerId))throw Error('Duplicate Shroud Archer fire');
  archerIds.add(shot.archerId);
  if(isHeroSuspended(archer)||!canFireShroudArrow(state,archer,target)||meleeUnits.has(archer.id)){
   events.push({phase:state.phase,kind:'shroud-arrow-blocked',unitId:shot.archerId,targetUnitId:shot.targetUnitId});continue;
  }
  const group=groups.get(target.id)??[];group.push(archer);groups.set(target.id,group);
 }
 const attacks=[];
 for(const [id,archers] of groups){
  const target=units.get(id),def=defs.get(target.typeId);
  const blessing=blessings.find(b=>b.sectorId===targetPosition(state,target)?.sectorId);
  const rangedCP=archers.reduce((n,u)=>n+effectiveCP(u,defs.get(u.typeId),{rules}),0)*(blessing?.multiplier??1)*(covered.has(target.locationId)?lightMultiplier("shroud-archer",rules.modifiers):1);
  const mass=effectiveCP(target,def,{rules});
  const band=rangedBaseLoss(rangedCP,mass,config.rangedRules.bands);
  const change=applyAttrition(target,band.hostLoss,def.baseAR);
  const pos=targetPosition(state,target);
  attacks.push({sectorId:pos.sectorId,positionId:pos.id,archerIds:archers.map(u=>u.id),targetUnitId:id,rangedCP,exposedMass:mass,ratio:band.ratio,changes:[change]});
 }
 return {attacks,events};
}
export function applyWraithDisruption(state,clusters,covered=lightCoverage(state)){
 const fraction=leapRules().arrivalCPDisruptionFraction;
 return clusters.map(c=>{
  const affected=new Set();
  for(const a of state.wraithArrivals??[]){
   if(!c.host.includes(a.unitId)||covered.has(a.positionId))continue;
   for(const id of a.markedUnitIds)if(c.coalition.includes(id)&&state.units.some(u=>u.id===id&&u.locationId===a.positionId))affected.add(id);
  }
  return affected.size?{...c,cpMultipliers:Object.fromEntries([...affected].map(id=>[id,1-fraction]))}:c;
 });
}

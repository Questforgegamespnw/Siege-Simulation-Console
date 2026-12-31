import {validMark} from '../lib/shroud.js';
import {resolveShroudFire,applyWraithDisruption} from './shroud-combat.js';
import {discoverEngagements} from './engagement-discovery.js';
import {resolveExteriorFire} from '../lib/ranged-fire.js';
import {resolveCombatPhase} from './combat-resolver.js';
import {reinforceSwarmers} from './swarmer-reinforcement.js';

/** All engagement results use the SAME pre-combat snapshot, then commit together. */
export function resolveBattlefieldCombat(state, config) {
  const discovered=discoverEngagements(state,config);
  const ranged=resolveExteriorFire(state,discovered.exterior,config);
  discovered.melee=applyWraithDisruption(state,discovered.melee);
  const melee=resolveCombatPhase(state,discovered.melee,config);
  const shroud=resolveShroudFire(state,config,discovered);
  const next=structuredClone(state);
  const before=new Map(state.units.map(u=>[u.id,u.cohesion]));
  const lossById=new Map();
  for(const result of [...ranged.engagements,...melee.engagements]) for(const change of result.changes) {
    if(lossById.has(change.unitId)) throw new Error(`Duplicate attrition ${change.unitId}`);
    lossById.set(change.unitId,change.loss);
  }
  // Direct Shroud arrows are an independent source of incoming attrition.
  // Target may also be fighting, but contributes CP only to its normal cluster.
  for(const attack of shroud.attacks)for(const change of attack.changes)lossById.set(change.unitId,(lossById.get(change.unitId)??0)+change.loss);
  for(const u of next.units) u.cohesion=Math.max(0,before.get(u.id)-(lossById.get(u.id)??0));
  next.events=[...(state.events??[]),...ranged.state.events.slice((state.events??[]).length),...melee.state.events.slice((state.events??[]).length)];
  next.shroudMarks=(state.shroudMarks??[]).filter(m=>validMark(next,m));
  next.events.push(...shroud.events);
  for(const attack of shroud.attacks){
   const target=next.units.find(u=>u.id===attack.targetUnitId);
   const marked=attack.changes[0].loss>0&&target.cohesion>0;
   next.events.push({phase:next.phase,kind:'shroud-arrow',...attack,marked});
   if(marked){next.shroudMarks=next.shroudMarks.filter(m=>m.targetUnitId!==target.id);next.shroudMarks.push({positionId:attack.positionId,targetUnitId:target.id,markedPhase:next.phase});}
  }
  delete next.shroudShots;delete next.wraithArrivals;
  const replacements=reinforceSwarmers(state,next,discovered,config);
  return {state:next,discovered,exterior:ranged.engagements,melee:melee.engagements,shroud:shroud.attacks,replacements};
}

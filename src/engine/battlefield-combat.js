import {applyLight,lightCoverage} from "../lib/light.js";
import {resolveChevronThreat} from './chevron.js';
import {blessingSectors,applyThuribleBlessing} from '../lib/thurible.js';
import {isHeroSuspended} from '../lib/hero-intervention.js';
import {canBarrage,barrageRules} from '../lib/ballista.js';
import {validMark} from '../lib/shroud.js';
import {resolveShroudFire,applyWraithDisruption} from './shroud-combat.js';
import {discoverEngagements} from './engagement-discovery.js';
import {resolveExteriorFire} from '../lib/ranged-fire.js';
import {resolveCombatPhase} from './combat-resolver.js';
import {reinforceSwarmers} from './swarmer-reinforcement.js';

/** All engagement results use the SAME pre-combat snapshot, then commit together. */
export function resolveBattlefieldCombat(state, config) {
  // Barrage is a non-damaging order. Compute its coverage before combat from
  // this phase's resolved positions; multiple batteries do not stack.
  const batteries=new Map();
  for(const shot of state.ballistaShots??[]){
    const unit=state.units.find(u=>u.id===shot.unitId);
    if(isHeroSuspended(unit)||!canBarrage(state,unit,shot.positionId))continue;
    const ids=batteries.get(shot.positionId)??[];
    ids.push(unit.id);batteries.set(shot.positionId,ids);
  }
  const barrages=[...batteries].map(([positionId,batteryIds])=>({positionId,batteryIds,sectorId:state.positions.find(p=>p.id===positionId).sectorId}));
  const barrageSectors=new Set(barrages.map(b=>b.sectorId));
  const discovered=discoverEngagements(state,config);
  for(const e of [...discovered.exterior,...discovered.melee])if(barrageSectors.has(e.sectorId)){
    e.suppressed=true;e.suppressionMultiplier=barrageRules().archerRangedCPMultiplier;
  }
  const ranged=resolveExteriorFire(state,discovered.exterior,config);
  const blessings=blessingSectors(state),covered=lightCoverage(state,config.routes);
  discovered.melee=applyLight(state,applyThuribleBlessing(state,applyWraithDisruption(state,discovered.melee,covered),blessings),config,covered);
  const melee=resolveCombatPhase(state,discovered.melee,config);
  const shroud=resolveShroudFire(state,config,discovered,blessings,covered);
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
  next.shroudMarks=(state.shroudMarks??[]).filter(m=>validMark(next,m)&&!covered.has(m.positionId));
  next.events.push(...shroud.events);
  for(const c of discovered.melee)if(c.lightAffectedIds?.length)next.events.push({phase:next.phase,kind:"consecrated-light",sectorId:c.sectorId,unitIds:c.lightAffectedIds});
  for(const b of blessings){
   const targets=[...new Set([...discovered.melee.filter(c=>c.sectorId===b.sectorId).flatMap(c=>c.host),...shroud.attacks.filter(a=>a.sectorId===b.sectorId).flatMap(a=>a.archerIds)])];
   if(targets.length)next.events.push({phase:next.phase,kind:'thurible-blessing',...b,unitIds:[...new Set([...b.sourceIds,...targets])],targetIds:targets});
  }
  for(const attack of shroud.attacks){
   const target=next.units.find(u=>u.id===attack.targetUnitId);
   const marked=attack.changes[0].loss>0&&target.cohesion>0&&!covered.has(attack.positionId);
   next.events.push({phase:next.phase,kind:'shroud-arrow',...attack,marked});
   if(marked){next.shroudMarks=next.shroudMarks.filter(m=>m.targetUnitId!==target.id);next.shroudMarks.push({positionId:attack.positionId,targetUnitId:target.id,markedPhase:next.phase});}
  }
  next.boltAnchors=barrages.map(b=>({positionId:b.positionId,batteryIds:b.batteryIds,firedPhase:next.phase}));
  for(const b of barrages)next.events.push({phase:next.phase,kind:'ballista-barrage',...b,unitIds:b.batteryIds,archerRangedCPMultiplier:barrageRules().archerRangedCPMultiplier});
  delete next.ballistaShots;
  delete next.shroudShots;delete next.wraithArrivals;
  resolveChevronThreat(state,next,discovered.melee,config);
  const replacements=reinforceSwarmers(state,next,discovered,config);
  return {state:next,discovered,exterior:ranged.engagements,melee:melee.engagements,shroud:shroud.attacks,barrages,replacements};
}

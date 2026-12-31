import {isHeroSuspended,heroCPMultiplier} from './hero-intervention.js';
import {isAirborne} from './flight.js';
import {defaultRules} from '../config/rules.js';
/** Pure, explicit combat-power calculations. No movement or ownership changes. */
export function effectiveCP(unit, archetype, {mode = 'normal', suppressed = false, suppressionMultiplier, ignoreHeroReduction=false, supportMultiplier, rules = defaultRules} = {}) {
  if(isHeroSuspended(unit))return 0;
  if (archetype?.baseCP == null) throw new Error(`Unresolved CP for ${unit.typeId}`);
  if (!(unit.cohesion >= 0 && unit.cohesion <= 100)) throw new Error(`Invalid cohesion for ${unit.id}`);
  const support = supportMultiplier ?? rules.modifiers.innerToOuterMeleeRangedCPMultiplier;
  const suppression=suppressed&&unit.typeId==='archer'?(suppressionMultiplier??rules.modifiers.shroudSuppressedArcherRangedCPMultiplier):1;
  let multiplier = 1;
  if (mode === 'climbing') multiplier = rules.combat.climbingHostCPMultiplier;
  else if (mode === 'capture') multiplier = rules.combat.captureHostCPMultiplier;
  else if (mode === 'archer-melee') {
    if (unit.typeId !== 'archer') throw new Error('Archer melee mode requires an archer');
    multiplier = rules.modifiers.archerMeleeCPMultiplier;
  } else if (mode === 'ranged') {
    if (!archetype.tags?.includes('ranged')) throw new Error('Ranged mode requires ranged tag');
    multiplier = suppression;
  } else if (mode === 'blind-volley') {
    if (!archetype.tags?.includes('ranged')) throw new Error('Blind volley requires ranged tag');
    multiplier = rules.combat.blindVolleyCPMultiplier * (suppression);
  } else if (mode === 'inner-support') {
    if (!archetype.tags?.includes('ranged')) throw new Error('Support requires ranged tag');
    multiplier = support * (suppression);
  } else if (mode !== 'normal') throw new Error(`Unsupported combat mode: ${mode}`);
  if(unit.typeId==='harpy'&&!isAirborne(unit))multiplier*=rules.modifiers.groundedHarpyCPMultiplier;
  return archetype.baseCP * unit.cohesion / 100 * multiplier * (ignoreHeroReduction?1:heroCPMultiplier(unit));
}
export function cpRatio(hostCP, coalitionCP) {
  if (hostCP < 0 || coalitionCP < 0) throw new Error('CP cannot be negative');
  if (coalitionCP === 0) return hostCP > 0 ? Infinity : null;
  return hostCP / coalitionCP;
}

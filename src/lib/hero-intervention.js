import {isSingleEntity} from './unit-capabilities.js';
// A hero engagement is separate from company orders, physical occupation and
// actual cohesion. GM adjudication queues a target cohesion, not combat damage.
export const isHeroSuspended=u=>u?.faction==='host'&&u.heroSuspended===true;
export const canHeroIntervene=u=>u?.faction==='host'&&u.typeId!=='shroud-ballista'&&u.cohesion>0;
export const canHeroSuspend=u=>canHeroIntervene(u)&&isSingleEntity(u);
export const heroCPMultiplier=u=>isHeroSuspended(u)?0:1-(u?.faction==='host'?(u.heroCPReductionPercent??0)/100:0);
export function registerHeroIntervention(state,{unitId,suspended=false,cpReductionPercent=0,projectedCohesion,expectedPhase}){
 if(expectedPhase!==state.phase)throw Error('Phase changed; refresh before recording heroic intervention');
 const unit=state.units.find(u=>u.id===unitId);
 if(!canHeroIntervene(unit))throw Error('Select one living Host combat unit');
 if(typeof suspended!=='boolean'||typeof projectedCohesion!=='number'||!Number.isFinite(projectedCohesion)||projectedCohesion<0||projectedCohesion>100)throw Error('Hero intervention requires a suspension flag and cohesion between 0 and 100');
 if(typeof cpReductionPercent!=='number'||!Number.isFinite(cpReductionPercent)||cpReductionPercent<0||cpReductionPercent>99)throw Error('Mass formation CP reduction must be between 0 and 99 percent');
 if(suspended&&!canHeroSuspend(unit))throw Error('Full suspension requires a single-entity unit; use a CP reduction for mass formations');
 if(cpReductionPercent>0&&canHeroSuspend(unit))throw Error('Single-entity units use full suspension rather than a partial reduction');
 const next=structuredClone(state),u=next.units.find(u=>u.id===unitId);
 if(suspended)u.heroSuspended=true;else delete u.heroSuspended;
 if(cpReductionPercent>0)u.heroCPReductionPercent=cpReductionPercent;else delete u.heroCPReductionPercent;
 if(projectedCohesion===u.cohesion)delete u.pendingHeroCohesion;else u.pendingHeroCohesion=projectedCohesion;
 return next;
}
/** Pure phase-boundary projection. Same input creates the same planning and
 * resolution state, so a queued loss can change legal movement before combat.
 * It is only committed once by the integrated resolver. */
export function prepareHeroPhase(state){
 if(!state.units.some(u=>u.pendingHeroCohesion!==undefined||isHeroSuspended(u)||u.heroCPReductionPercent>0))return state;
 const next=structuredClone(state);next.events??=[];
 for(const u of next.units){
  if(u.pendingHeroCohesion!==undefined){
   const before=u.cohesion;u.cohesion=u.pendingHeroCohesion;delete u.pendingHeroCohesion;
   next.events.push({phase:next.phase+1,kind:'hero-cohesion-adjusted',unitId:u.id,positionId:u.locationId,before,after:u.cohesion});
   if(u.cohesion<=0){delete u.heroSuspended;delete u.heroCPReductionPercent;}
  }
  if(u.heroCPReductionPercent>0&&u.cohesion>0)next.events.push({phase:next.phase+1,kind:'hero-cp-reduced',unitId:u.id,positionId:u.locationId,reductionPercent:u.heroCPReductionPercent});
  if(isHeroSuspended(u)&&u.cohesion>0)next.events.push({phase:next.phase+1,kind:'hero-cp-suspended',unitId:u.id,positionId:u.locationId,cohesion:u.cohesion});
 }
 return next;
}

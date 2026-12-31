import {defaultGateRules as rules} from '../config/rules.js';
import {isHeroSuspended} from './hero-intervention.js';
export const isSiegeBeast=u=>u?.faction==='host'&&u.typeId==='siege-beast';
export const gateIntegrity=s=>s.gateIntegrity??rules.initialIntegrity;
export const gateExists=s=>(s.positions??[]).some(p=>p.id===rules.entryId&&p.sectorId===rules.sectorId)&&(s.hostNodes??[]).some(n=>n.id===rules.approachId);
export const gateBreached=s=>gateExists(s)&&gateIntegrity(s)===0;
export const gateCondition=n=>n===0?'Breached':n<=25?'Critical':n<=50?'Compromised':n<=75?'Damaged':n<100?'Battered':'Intact';
export const gateSlotOwner=s=>s.units.find(u=>u.id===s.gateAttackerId&&isSiegeBeast(u)&&u.cohesion>0&&u.locationId===rules.approachId&&(s.standingOrders??[]).some(o=>o.status==='active'&&o.verb==='batter-gate'&&o.unitIds.includes(u.id)));
export const gateView=s=>({integrity:gateIntegrity(s),condition:gateCondition(gateIntegrity(s)),attackerId:gateSlotOwner(s)?.id??null,approachId:rules.approachId,entryId:rules.entryId});
export function resolveGateDamage(moved,next){
 if(!gateExists(moved))return;
 next.gateIntegrity=gateIntegrity(moved);
 const u=moved.units.find(u=>u.id===moved.gateStrikeId);
 delete next.gateStrikeId;
 if(u&&isSiegeBeast(u)&&u.cohesion>0&&!isHeroSuspended(u)&&u.locationId===rules.approachId&&next.gateIntegrity>0){
  const before=next.gateIntegrity,after=Math.max(0,before-rules.damagePerPhase);
  next.gateIntegrity=after;
  next.events.push({phase:next.phase,kind:after===0?'gate-breached':'gate-battered',sectorId:rules.sectorId,unitId:u.id,before,after,damage:before-after});
 }
 if(next.gateIntegrity===0||!gateSlotOwner(next))delete next.gateAttackerId;
}

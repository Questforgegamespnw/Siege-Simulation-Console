import {defaultAbilities} from '../config/rules.js';
export const isBallista=u=>u?.faction==='host'&&u.typeId==='shroud-ballista';
export const isBlackKnight=u=>u?.faction==='host'&&u.typeId==='black-knight';
export const ballistaVerbs=new Set(['ballista-barrage','black-knight-vault']);
export const barrageRules=()=>defaultAbilities.abilities.find(x=>x.id==='ballista-barrage');
export const outerTarget=(s,id)=>s.positions.find(p=>p.id===id&&p.zone==='outer');
export const validBoltAnchor=(s,a)=>!!outerTarget(s,a.positionId)&&Number.isInteger(a.firedPhase)&&a.firedPhase===s.phase&&Array.isArray(a.batteryIds)&&a.batteryIds.length>0&&new Set(a.batteryIds).size===a.batteryIds.length&&a.batteryIds.every(id=>isBallista(s.units.find(u=>u.id===id)));
export const activeBoltAnchors=s=>(s.boltAnchors??[]).filter(a=>validBoltAnchor(s,a));
export function canBarrage(s,u,to){
 const p=outerTarget(s,to),n=s.hostNodes.find(n=>n.id===u?.locationId);
 return isBallista(u)&&u.cohesion>0&&!!p&&n?.kind==='approach'&&n.sectorId===p.sectorId;
}
export function canVault(s,u,to){
 const p=outerTarget(s,to),n=s.hostNodes.find(n=>n.id===u?.locationId);
 return isBlackKnight(u)&&u.cohesion>0&&!!p&&['approach','climbing'].includes(n?.kind)&&n.sectorId===p.sectorId;
}

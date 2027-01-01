import {lightCoverage} from "./light.js";
import {surfacePosition} from './flight.js';
import {defaultAbilities} from '../config/rules.js';

export const isShroudArcher=u=>u?.faction==='host'&&u.typeId==='shroud-archer';
export const isWraith=u=>u?.faction==='host'&&u.typeId==='wraith';
export const shroudVerbs=new Set(['shroud-arrow','wraith-leap']);
export const leapRules=()=>defaultAbilities.abilities.find(a=>a.id==='wraith-leap');
export const targetPosition=(state,u)=>state.positions.find(p=>p.id===u?.locationId&&surfacePosition(p));
export function validMark(state,mark,phase=state.phase){
 const u=state.units.find(u=>u.id===mark.targetUnitId);
 return phase>=mark.markedPhase&&phase-mark.markedPhase<leapRules().markValidPhases&&u?.faction==='coalition'&&u.cohesion>0&&u.locationId===mark.positionId&&!!targetPosition(state,u);
}
export const activeMarks=state=>{const covered=lightCoverage(state);return (state.shroudMarks??[]).filter(m=>validMark(state,m)&&!covered.has(m.positionId));};
export function canFireShroudArrow(state,archer,target){
 const position=targetPosition(state,target);
 const origin=state.hostNodes.find(n=>n.id===archer?.locationId&&n.kind==='approach');
 return isShroudArcher(archer)&&archer.cohesion>0&&target?.faction==='coalition'&&target.cohesion>0&&!!position&&origin?.sectorId===position.sectorId;
}
// Leap footprints are retained for reporting/checkpoint compatibility;
// occupancy is governed separately by the archetype single-entity tag.

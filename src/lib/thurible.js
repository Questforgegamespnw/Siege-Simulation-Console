import {defaultAbilities} from '../config/rules.js';
import {isHeroSuspended} from './hero-intervention.js';
import {airAnchor} from './flight.js';
const blessingRules=()=>defaultAbilities.abilities.find(a=>a.id==='thurible-blessing');
export const isThuriblePriest=u=>u?.faction==='host'&&u.typeId==='thurible-priest';
// Retain the original archetype/id for checkpoint compatibility.
export const isThuribleCommander=u=>u?.faction==='host'&&u.typeId==='chevron-commander';
export const isBlessingSource=u=>isThuriblePriest(u)||isThuribleCommander(u)&&blessingRules().commanderProvidesBlessing===true;
export function unitSector(s,u){
 const id=airAnchor(u)??u?.locationId;
 return (s.positions??[]).find(p=>p.id===id)?.sectorId??(s.hostNodes??[]).find(n=>n.id===id)?.sectorId??null;
}
export function blessingSectors(s){
 const sectors=new Map();
 for(const u of s.units){
  if(!isBlessingSource(u)||u.cohesion<=0||isHeroSuspended(u))continue;
  const sector=unitSector(s,u);
  if(!sector)continue;
  const sources=sectors.get(sector)??[];
  sources.push(u.id);sectors.set(sector,sources);
 }
 return [...sectors].map(([sectorId,sourceIds])=>({sectorId,sourceIds,multiplier:1+blessingRules().hostCPBonusFraction}));
}
export function applyThuribleBlessing(state,clusters,blessings=blessingSectors(state)){
 const bySector=new Map(blessings.map(b=>[b.sectorId,b]));
 return clusters.map(c=>{
  const blessing=bySector.get(c.sectorId);
  if(!blessing)return c;
  const multipliers={...c.cpMultipliers};
  for(const id of c.host)multipliers[id]=(multipliers[id]??1)*blessing.multiplier;
  return {...c,cpMultipliers:multipliers,thuribleSourceIds:blessing.sourceIds};
 });
}

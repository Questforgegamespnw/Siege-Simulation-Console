import {localNetwork} from '../lib/local-network.js';
import {positionState} from '../lib/position-state.js';
import {isSupportTeam} from '../lib/unit-capabilities.js';

const regular=u=>u?.faction==='coalition'&&!isSupportTeam(u)&&u.cohesion>0;
export const formationLine=p=>['outer','inner','single'].includes(p?.zone);
export const isFormation=o=>o.deploymentMode==='formation';
export const isPositionOrder=o=>['reinforce','withdraw'].includes(o.verb);

// A reservation is intent, not occupation. Existing occupants and pending arrivals
// count once. Keep the allocation across phases, and release on reassignment/depletion.
export function allocateFormationTargets(state,config,standings){
 const units=new Map(state.units.map(u=>[u.id,u])),positions=new Map(state.positions.map(p=>[p.id,p]));
 const slots=new Map(),allocated={};
 const reserve=(id,p)=>{if(!regular(units.get(id))||!positions.has(p))return;if(!slots.has(p))slots.set(p,new Set());slots.get(p).add(id);};
 for(const u of state.units)reserve(u.id,u.locationId);
 for(const p of state.pendingOrders??[])reserve(p.unitId,p.to);
 for(const o of standings.filter(o=>o.status==='active'&&isPositionOrder(o))){
  if(isFormation(o)){
   const old=o.formationTargets??{},anchor=positions.get(o.targetId);
   const kept=Object.fromEntries(Object.entries(old).filter(([id,p])=>{
    const target=positions.get(p);
    return o.unitIds.includes(id)&&regular(units.get(id))&&target?.sectorId===anchor?.sectorId&&target?.zone===anchor?.zone;
   }));
   allocated[o.id]=kept;for(const [id,p] of Object.entries(kept))reserve(id,p);
  }else for(const id of o.unitIds)reserve(id,o.targetId);
 }
 if(!Object.keys(allocated).length)return {allocated,slots:new Map()};
 const graph=localNetwork(config.fortress,config.routes);
 for(const o of standings.filter(o=>o.status==='active'&&isFormation(o))){
  const anchor=positions.get(o.targetId);if(!formationLine(anchor))continue;
  const line=state.positions.filter(p=>p.sectorId===anchor.sectorId&&p.zone===anchor.zone);
  const index=line.findIndex(p=>p.id===anchor.id);
  const targets=[...line].sort((a,b)=>Math.abs(line.indexOf(a)-index)-Math.abs(line.indexOf(b)-index));
  const assignments=allocated[o.id];
  const available=(u,p)=>{
   // Ordinary formation fill never attacks a defended/contested/Host-owned slot
   // or recruits an unmapped position as if there were a local route.
   const status=positionState(state,p.id,config.controlRules);
   if(p.controller!=='coalition'||status.contested||status.controlChallenge||status.effectiveDenial.includes('host'))return false;
   if(u.locationId!==p.id&&!graph.has(p.id))return false;
   return (slots.get(p.id)?.size??0)-(slots.get(p.id)?.has(u.id)?1:0)<p.capacity;
  };
  // Retain existing members actually holding a line slot, avoiding unnecessary swaps.
  for(const id of o.unitIds)if(!assignments[id]&&regular(units.get(id))){
   const u=units.get(id),p=targets.find(p=>p.id===u.locationId);
   if(p&&available(u,p)){assignments[id]=p.id;reserve(id,p.id);}
  }
  for(const id of o.unitIds)if(!assignments[id]&&regular(units.get(id))){
   const p=targets.find(p=>available(units.get(id),p));
   if(p){assignments[id]=p.id;reserve(id,p.id);}
  }
 }
 // Exact intent influences allocation, but must not invalidate an older
 // formation reservation during execution. Only actual incoming traffic
 // and committed formation slots are counted in the route check.
 const formationSlots=new Map();
 for(const map of Object.values(allocated))for(const [id,p] of Object.entries(map)){
  if(!formationSlots.has(p))formationSlots.set(p,new Set());formationSlots.get(p).add(id);
 }
 return {allocated,slots:formationSlots};
}

// Exclude the moving company itself. Regular positions and two-space musters
// must not be filled by overlapping formation transit reservations.
export function formationRouteAvailable(state,u,order,accepted,slots){
 const target=state.positions.find(p=>p.id===order.to);if(!target)return false;
 const status=positionState(state,target.id);
 // Muster is a transit entrance, not a reserved defensive-line slot.
 // Formation troops can fight their way into it without assaulting their
 // assigned line position. Ordinary destination capacity still applies.
 const musterContact=target.zone==='muster'&&(order.kind==='zone-move'||order.kind==='local-assault'||order.kind==='local-move');
 if(status.controlChallenge)return false;
 if(!musterContact&&(order.assault||order.kind==='local-assault'||target.controller==='host'||status.contested||status.effectiveDenial.includes('host')))return false;
 const assigned=new Set(slots.get(target.id)??[]);
 for(const other of state.units)if(regular(other)&&other.locationId===target.id)assigned.add(other.id);
 for(const p of state.pendingOrders??[])if(p.to===target.id&&regular(state.units.find(x=>x.id===p.unitId)))assigned.add(p.unitId);
 for(const a of accepted){
  if(a.kind==='local-move'||a.kind==='local-assault'||a.kind==='zone-move'){
   const other=state.units.find(x=>x.id===a.unitId);
   if(regular(other)&&other.locationId===target.id)assigned.delete(other.id);
   if(regular(other)&&a.to===target.id)assigned.add(other.id);
  }
 }
 assigned.delete(u.id);
 return target.capacity==null||assigned.size<target.capacity;
}

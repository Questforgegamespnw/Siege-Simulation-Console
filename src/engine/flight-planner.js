import {airAnchor,isAirborne,airLocation} from '../lib/flight.js';
import {ordinaryCombatProfile} from '../lib/unit-capabilities.js';

export function flightComplete(order,u){
 switch(order.verb){
  case 'take-flight':return isAirborne(u);
  case 'fly-to':return u.locationId===airLocation(order.targetId);
  case 'land':return !isAirborne(u);
  case 'capture-ground':return false;
 }
}
export function planFlight(state,config,standing,eligible,{accept,lastReason}){
 const blocked=[];
 for(const id of eligible){
  const u=state.units.find(x=>x.id===id);
  if(state.pendingOrders?.some(p=>p.unitId===id)||flightComplete(standing,u))continue;
  if(standing.verb==='capture-ground'&&state.positions.find(p=>p.id===u.locationId)?.controller==='host')continue;
  if(!ordinaryCombatProfile(u,config)){blocked.push({unitId:id,reason:'combat-profile-incomplete'});continue;}
  const kind=standing.verb==='capture-ground'?'host-capture':standing.verb==='land'?'air-land':isAirborne(u)?'air-fly':'air-takeoff';
  const to=kind==='host-capture'?u.locationId:kind==='air-land'?airAnchor(u):kind==='air-fly'?standing.targetId:u.locationId;
  if(!accept({unitId:id,kind,to}))blocked.push({unitId:id,reason:lastReason()??'flight-action-unavailable'});
 }
 return blocked;
}

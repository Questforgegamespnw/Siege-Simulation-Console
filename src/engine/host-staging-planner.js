import {isBallista} from '../lib/ballista.js';
import {securedHostPosition} from '../lib/position-state.js';
import {ordinaryCombatProfile} from '../lib/unit-capabilities.js';

/** Physical approach staging and exterior return only. No implicit flight,
 * climbing, attacks, siege targeting or leap. Unresolved combat profiles stay
 * at reserve because approach nodes are exposed to real archer fire. */
export function planHostStaging(state,config,standing,eligible,{accept,accepted,lastReason}){
 const topology=config.hostTopology,nexus=topology.nexusId;
 const nodes=new Map(topology.nodes.map(n=>[n.id,n]));
 const units=new Map(state.units.map(u=>[u.id,u]));
 const returning=standing.verb==='return-nexus';
 const approaches=topology.edges.filter(e=>e.from===nexus&&e.kind==='exterior-approach'&&nodes.get(e.to)?.sectorId===standing.targetId).map(e=>e.to);
 const blocked=[];
 for(const id of eligible){
  const u=units.get(id),from=u.locationId;
  if(state.pendingOrders?.some(p=>p.unitId===id))continue;
  if(returning&&from===nexus||!returning&&approaches.includes(from))continue;
  if(!returning&&!isBallista(u)&&!ordinaryCombatProfile(u,config)){blocked.push({unitId:id,reason:'combat-profile-incomplete'});continue;}
  let choices=[];
  if(from===nexus&&!returning){
   if(!approaches.length){blocked.push({unitId:id,reason:'no-exterior-access'});continue;}
   if(accepted.filter(o=>o.kind==='host-step'&&units.get(o.unitId)?.locationId===nexus).length>=3)continue;
   const load=p=>state.units.filter(x=>x.locationId===p&&x.cohesion>0).length+accepted.filter(o=>o.to===p).length;
   choices=[...approaches].sort((a,b)=>load(a)-load(b));
  }else{
   choices=topology.edges.filter(e=>e.to===from&&e.bidirectional&&['climb','exterior-approach','assault-entry'].includes(e.kind)).map(e=>e.from);
  }
  if(choices.some(to=>accept({kind:'host-step',unitId:id,to})))continue;
  const origin=state.positions.find(p=>p.id===from);
  if(!choices.length&&origin&&['inner','muster'].includes(origin.zone)){
   const exits=state.positions.filter(p=>p.sectorId===origin.sectorId&&p.zone==='outer'&&securedHostPosition(state,p.id));
   if(exits.some(p=>accept({kind:'local-move',unitId:id,to:p.id})))continue;
  }
  blocked.push({unitId:id,reason:choices.length?lastReason()??'no-route-candidate':'exterior-return-unavailable'});
 }
 return blocked;
}
export function stagingComplete(state,o,unit){
 return o.verb==='return-nexus'?unit.locationId===state.hostNodes.find(n=>n.kind==='host-reserve')?.id:
 state.hostNodes.some(n=>n.id===unit.locationId&&n.kind==='approach'&&n.sectorId===o.targetId);
}

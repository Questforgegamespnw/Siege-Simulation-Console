import {canGroundAssault,isSingleEntity,ordinaryCombatProfile} from '../lib/unit-capabilities.js';
import {localNetwork,positionOccupancy} from '../lib/local-network.js';
import {securedHostPosition} from '../lib/position-state.js';
import {routeCandidates} from './standing-route-planner.js';

/** Targets are physical fortress sectors, never arbitrary UI strings or exterior staging nodes. */
export function assaultTargets(state){
 return [...new Set(state.positions.filter(p=>['outer','inner','single','muster','reserve'].includes(p.zone)).map(p=>p.sectorId))];
}
export const isAssaultVerb=verb=>verb==='assault-sector'||verb==='assault-east-wall';
export const assaultTarget=standing=>standing.verb==='assault-east-wall'?'east-wall':standing.targetId;

/** Objective policy only: every proposal is checked against the complete accepted
 * movement batch by the persistent-order planner. No fabricated edges or capture.
 * Retains the existing three-company nexus dispatch budget across the phase. */
export function planSectorAssault(state,config,standing,eligible,{accept,accepted,lastReason}){
 const sector=assaultTarget(standing),topology=config.hostTopology,nexus=topology.nexusId;
 const positions=new Map(state.positions.map(p=>[p.id,p]));
 const nodes=new Map(topology.nodes.map(n=>[n.id,n]));
 const graph=localNetwork(config.fortress);
 const unitById=new Map(state.units.map(u=>[u.id,u]));
 const units=state.units.filter(u=>eligible.includes(u.id)&&canGroundAssault(u)
   &&u.cohesion>0&&!state.pendingOrders?.some(o=>o.unitId===u.id)&&!u.locationId.startsWith('EN_ROUTE:'));
 const done=new Set(),blocked=[];
 const block=(u,reason)=>{blocked.push({unitId:u.id,reason});done.add(u.id);};
 const tryOrders=(u,candidates)=>{
  for(const o of candidates)if(accept(o)){done.add(u.id);return true;}
  return false;
 };
 for(const u of units)if(!ordinaryCombatProfile(u,config))block(u,'combat-profile-incomplete');
 const order=(u,kind,to)=>({unitId:u.id,kind,to});
 const edges=(from,kind)=>topology.edges.filter(e=>e.from===from&&e.kind===kind);
 const approaches=edges(nexus,'exterior-approach').map(e=>e.to).filter(id=>nodes.get(id)?.sectorId===sector);
 const occupancy=id=>state.units.filter(u=>u.faction==='host'&&!isSingleEntity(u,config.hostTypes)&&u.locationId===id).length
   +accepted.filter(o=>o.to===id&&o.kind!=='host-capture'&&o.kind!=='zone-move').length
   -accepted.filter(o=>unitById.get(o.unitId)?.locationId===id&&o.kind!=='host-capture').length;
 const byOccupancy=ids=>[...ids].sort((a,b)=>occupancy(a)-occupancy(b));
 const laneLoad=approach=>occupancy(approach)+edges(approach,'climb').reduce((n,e)=>
  n+occupancy(e.to)+edges(e.to,'assault-entry').reduce((m,w)=>m+occupancy(w.to),0),0);
 const byLaneLoad=ids=>[...ids].sort((a,b)=>laneLoad(a)-laneLoad(b));
 const localKind=to=>positionOccupancy(state,to).defendedBy.includes('coalition')?'local-assault':'local-move';
 // First commit capture where possible. Only one company per position; the rest
 // may fight or advance if the resolver permits it. Capture is never instantaneous.
 for(const u of units){
  if(done.has(u.id))continue;
  const p=positions.get(u.locationId);
  if(p?.sectorId!==sector||!['outer','inner','single'].includes(p.zone)||p.controller!=='coalition'
    ||positionOccupancy(state,p.id).defendedBy.includes('coalition'))continue;
  if(accepted.some(o=>o.kind==='host-capture'&&o.to===p.id))continue;
  if(!tryOrders(u,[order(u,'host-capture',p.id)]))block(u,lastReason()??'movement-rejected');
 }
 // Cross-sector travel follows the existing macro planner. Outer positions
 // without a legal internal departure remain blocked rather than teleporting.
 const anchor=state.positions.find(p=>p.sectorId===sector&&['inner','single','reserve','muster'].includes(p.zone));
 for(const u of units){
  if(done.has(u.id)||u.locationId===nexus||nodes.has(u.locationId)&&!positions.has(u.locationId))continue;
  const p=positions.get(u.locationId);
  if(!p||p.sectorId===sector)continue;
  const choices=anchor?routeCandidates(state,u,anchor.id,config,{avoidZones:standing.routeVisited?.[u.id]??[]}):[];
  if(!tryOrders(u,choices))block(u,choices.length?(lastReason()??'no-route-candidate'):'no-route-candidate');
 }
 // Local priorities keep attack frontage separate from waiting reinforcements:
 // outer -> inner, secured inner -> muster, muster -> unsecured inner/single.
 // Gatehouse/residential outer access is deliberately not assumed.
 for(const u of units){
  if(done.has(u.id))continue;
  const from=positions.get(u.locationId);
  if(from?.sectorId!==sector)continue;
  let targets=[];
  if(from.zone==='outer'&&(from.controller==='host'||!positionOccupancy(state,from.id).defendedBy.includes('coalition'))){
   targets=[...(graph.get(from.id)??[])].filter(id=>positions.get(id)?.zone==='inner');
   if(!targets.length){block(u,'local-access-unmapped');continue;}
  }else if(['inner','single'].includes(from.zone)&&from.controller==='host'){
   targets=[...(graph.get(from.id)??[])].filter(id=>positions.get(id)?.zone==='muster');
   // A secured Dawnstone line can spread to uncaptured positions through
   // the muster graph; the existing local-path resolver must permit it.
   if(from.zone==='single')targets=state.positions.filter(p=>p.sectorId===sector&&p.zone==='single'&&p.controller!=='host').map(p=>p.id).concat(targets);
  }else if(from.zone==='muster'&&!positionOccupancy(state,from.id).defendedBy.includes('coalition')){
   targets=[...(graph.get(from.id)??[])].filter(id=>positions.get(id)?.controller!=='host');
  }
  if(!targets.length)continue; // ordinary active engagement or secured position
  if(!tryOrders(u,byOccupancy(targets).map(to=>order(u,localKind(to),to)))){
   // A fully occupied muster is a normal holding posture, not a failed order.
   if(from.zone==='outer'||from.zone==='muster')block(u,lastReason()??'no-route-candidate');
  }
 }
 // Exterior units can return by existing reverse edges if reassigned to
 // another exterior front; no jumping between approach/climbing stacks.
 for(const u of units){
  if(done.has(u.id))continue;
  const from=u.locationId,node=nodes.get(from);
  if(from===nexus){
   if(!approaches.length){block(u,'no-exterior-access');continue;}
   const dispatched=accepted.filter(o=>unitById.get(o.unitId)?.locationId===nexus&&o.kind==='host-step').length;
   if(dispatched>=3)continue; // waiting in reserve, not an obstruction
   if(!tryOrders(u,byLaneLoad(approaches).map(to=>order(u,'host-step',to))))block(u,lastReason()??'no-route-candidate');
  }else if(node&&node.sectorId!==sector){
   if(!approaches.length){block(u,'no-exterior-access');continue;}
   const reverse=topology.edges.filter(e=>e.to===from&&e.bidirectional&&['climb','exterior-approach'].includes(e.kind)).map(e=>order(u,'host-step',e.from));
   if(!tryOrders(u,reverse))block(u,reverse.length?(lastReason()??'no-route-candidate'):'no-route-candidate');
  }else if(node?.kind==='approach'){
   const choices=edges(from,'climb').map(e=>order(u,'host-step',e.to));
   // Full staging lane is expected queue behavior; non-capacity rejection
   // is an actual obstruction and must explain why the advance stalled.
   if(!tryOrders(u,choices)&&(!choices.length||!['frontage-full','destination-at-capacity'].includes(lastReason())))block(u,choices.length?(lastReason()??'movement-rejected'):'no-route-candidate');
  }else if(node?.kind==='climbing'){
   const choices=edges(from,'assault-entry').map(e=>order(u,securedHostPosition(state,e.to)?'host-step':'host-assault-contact',e.to));
   if(!tryOrders(u,choices)&&(!choices.length||!['frontage-full','destination-at-capacity'].includes(lastReason())))block(u,choices.length?(lastReason()??'movement-rejected'):'no-route-candidate');
  }else if(node?.kind==='interior-passage'){
   const choices=edges(from,'interior-assault-entry').map(e=>order(u,securedHostPosition(state,e.to)?'host-step':'host-assault-inner',e.to));
   if(!tryOrders(u,choices))block(u,choices.length?(lastReason()??'no-route-candidate'):'no-route-candidate');
  }
 }
 return blocked;
}

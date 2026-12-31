import {gateBreached} from '../lib/gate.js';
import {canGroundAssault,ordinaryCombatProfile} from '../lib/unit-capabilities.js';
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
 const graph=localNetwork(config.fortress,config.routes);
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
 // Tactical distribution is independent of physical frontage. Specialists
 // may stack, but an autonomous assault still spreads across available goals.
 const aliveHost=u=>u?.faction==='host'&&u.cohesion>0;
 const occupancy=id=>state.units.filter(u=>aliveHost(u)&&u.locationId===id).length
   +accepted.filter(o=>o.to===id&&o.kind!=='host-capture'&&o.kind!=='zone-move'&&aliveHost(unitById.get(o.unitId))).length
   -accepted.filter(o=>unitById.get(o.unitId)?.locationId===id&&o.kind!=='host-capture'&&aliveHost(unitById.get(o.unitId))).length;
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
 // Pursue uncaptured positions through the existing local graph, not surplus
 // occupied frontage. East/West 4/5 are accessible via the existing muster
 // connections, never by an invented direct outer entry. The resolver checks
 // every intermediate node for effective enemy denial.
 const wall=sector==='east-wall'||sector==='west-wall';
 const unclaimed=zone=>state.positions.filter(p=>p.sectorId===sector&&p.zone===zone&&p.controller!=='host').map(p=>p.id);
 const remainingInner=unclaimed('inner'),remainingOuter=unclaimed('outer');
 for(const u of units){
  if(done.has(u.id))continue;
  const from=positions.get(u.locationId);
  if(from?.sectorId!==sector)continue;
  const adjacent=[...(graph.get(from.id)??[])];
  const muster=adjacent.filter(id=>positions.get(id)?.zone==='muster');
  let priorityGroups=[];
  if(from.zone==='outer'&&(from.controller==='host'||!positionOccupancy(state,from.id).defendedBy.includes('coalition'))){
   const direct=adjacent.filter(id=>positions.get(id)?.zone==='inner');
   if(!direct.length){block(u,'local-access-unmapped');continue;}
   if(wall){
    priorityGroups=[direct.filter(id=>remainingInner.includes(id)),remainingInner.filter(id=>!direct.includes(id)),
      remainingOuter.filter(id=>id!==from.id)];
    // If a defended muster denies further interior access, first enter its
    // reachable neighbouring line, and fight the muster as a real compartment.
    if(remainingInner.length)priorityGroups.push(direct.filter(id=>positions.get(id)?.controller==='host'));
   }else priorityGroups=[direct];
  }else if(['inner','single'].includes(from.zone)&&from.controller==='host'){
   if(wall&&from.zone==='inner'){
    priorityGroups=[remainingInner,remainingOuter];
    // An effective muster defense may be the obstacle; assault it physically.
    priorityGroups.push(muster.filter(id=>positionOccupancy(state,id).defendedBy.includes('coalition')));
   }else{
    priorityGroups=[from.zone==='single'?unclaimed('single'):[],muster];
   }
  }else if(from.zone==='muster'&&!positionOccupancy(state,from.id).defendedBy.includes('coalition')){
   priorityGroups=[adjacent.filter(id=>positions.get(id)?.controller!=='host')];
   if(wall)priorityGroups.push(remainingOuter);
  }
  const targets=[...new Set(priorityGroups.flatMap(byOccupancy))].filter(id=>id!==from.id);
  if(!targets.length)continue; // no unresolved reachable objective; hold ground
  if(!tryOrders(u,targets.map(to=>order(u,localKind(to),to)))){
   if(wall||from.zone==='outer'||from.zone==='muster')block(u,lastReason()??'no-route-candidate');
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
   const gateApproach=sector==='gatehouse'&&gateBreached(state)?topology.edges.find(e=>e.kind==='gate-breach')?.from:null;
   const lanes=byLaneLoad(approaches);if(gateApproach&&lanes.includes(gateApproach))lanes.sort((a,b)=>Number(b===gateApproach)-Number(a===gateApproach));
   if(!tryOrders(u,lanes.map(to=>order(u,'host-step',to))))block(u,lastReason()??'no-route-candidate');
  }else if(node&&node.sectorId!==sector){
   if(!approaches.length){block(u,'no-exterior-access');continue;}
   const reverse=topology.edges.filter(e=>e.to===from&&e.bidirectional&&['climb','exterior-approach'].includes(e.kind)).map(e=>order(u,'host-step',e.from));
   if(!tryOrders(u,reverse))block(u,reverse.length?(lastReason()??'no-route-candidate'):'no-route-candidate');
  }else if(node?.kind==='approach'){
   const choices=[...edges(from,'gate-breach').filter(()=>gateBreached(state)).map(e=>order(u,'gate-entry',e.to)),...edges(from,'climb').map(e=>order(u,'host-step',e.to))];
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

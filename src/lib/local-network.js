import {positionState} from './position-state.js';

/** Explicit local graph. One muster position has capacity two; it is not two separate nodes. */
export function localNetwork(fortress,routes) {
  const graph = new Map();
  const link=(a,b)=>{if(!graph.has(a))graph.set(a,new Set());if(!graph.has(b))graph.set(b,new Set());graph.get(a).add(b);graph.get(b).add(a);};
  for(const prefix of ['EW','WW']) {
    const sector=prefix==='EW'?'east-wall':'west-wall';
    const ids=new Set(fortress.positions.filter(p=>p.sectorId===sector).map(p=>p.id));
    for(let o=1;o<=3;o++)for(let i=1;i<=3;i++)if(ids.has(`${prefix}OP_${o}`)&&ids.has(`${prefix}IP_${i}`))link(`${prefix}OP_${o}`,`${prefix}IP_${i}`);
  }
  // Muster connections already exist in scenario reinforcement data, equally
  // available to either faction when physical denial permits. Legacy callers
  // supplying only a fortress derive the same links from its muster/line metadata.
  const positions=new Map(fortress.positions.map(p=>[p.id,p]));
  const access=routes?.localAccess??fortress.sectors.filter(s=>s.musterPointId).map(s=>({
    sectorId:s.id,fromPositionId:s.musterPointId,toPositionIds:fortress.positions.filter(p=>p.sectorId===s.id&&['inner','single'].includes(p.zone)).map(p=>p.id)
  }));
  for(const edge of access){
    const from=positions.get(edge.fromPositionId);
    if(from?.zone!=='muster'||from.sectorId!==edge.sectorId)continue;
    for(const id of edge.toPositionIds){
      const to=positions.get(id);
      if(to?.sectorId===from.sectorId&&['inner','single'].includes(to.zone))link(from.id,id);
    }
  }
  return graph;
}
export function positionOccupancy(state,id) {
  const status=positionState(state,id);
  return {occupied:status.occupants.length>0,defendedBy:status.effectiveDenial,contested:status.contested};
}
/** Find a route without traversing effective enemies. Destination can be enemy defended only for an assault order. */
export function localPath(state,fortress,unit,destination,{assault=false,routes}={}) {
  const graph=localNetwork(fortress,routes);
  const positions=new Map(state.positions.map(p=>[p.id,p]));
  const origin=positions.get(unit.locationId),target=positions.get(destination);
  if(!origin||!target||origin.sectorId!==target.sectorId||origin.id===target.id)throw new Error('Local travel requires distinct positions in the same sector');
  if(!graph.has(origin.id)||!graph.has(target.id))throw new Error('No local movement connection');
  // A Host company in a Coalition-controlled wall foothold cannot exploit it until captured.
  if(unit.faction==='host'&&origin.zone==='outer'&&origin.controller!=='host' && !positionState(state,origin.id).canEnter('host'))throw new Error('Effective defenders prevent interior transit');
  // A defended muster is a physical choke point. Arrivals can make contact
  // there but cannot then walk straight through its effective defenders.
  if(origin.zone==='muster'&&!positionState(state,origin.id).canEnter(unit.faction))throw new Error('Effective defenders prevent muster transit');
  const queue=[[origin.id]];const seen=new Set([origin.id]);
  for(let i=0;i<queue.length;i++){
    const path=queue[i];
    for(const id of graph.get(path.at(-1))??[]){
      if(seen.has(id))continue;
      const p=positions.get(id);
      if(!p)continue;
      const status=positionOccupancy(state,id);
      // Contested occupancy alone never blocks traversal: only effective enemy denial does.
      if(status.defendedBy.some(f=>f!==unit.faction)&&!(assault&&id===destination))continue;
      if(id===destination)return [...path,id];
      seen.add(id);queue.push([...path,id]);
    }
  }
  throw new Error('No unblocked local path');
}

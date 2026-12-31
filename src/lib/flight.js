// Air locations are runtime coordinates over existing surface positions, not
// physical fortress nodes or routes. Legacy units without an air location are grounded.
export const isFlier=u=>u?.faction==='host'&&['harpy','dragon'].includes(u.typeId);
export const isAirborne=u=>isFlier(u)&&u.locationId?.startsWith('AIR:');
export const airAnchor=u=>isAirborne(u)?u.locationId.slice(4):null;
export const airLocation=id=>'AIR:'+id;
export const surfacePosition=p=>!!p&&['outer','inner','single'].includes(p.zone);
export const canUseAirAnchor=(state,id)=>state.positions.some(p=>p.id===id&&surfacePosition(p))||
 state.hostNodes.some(n=>n.id===id&&['host-reserve','approach'].includes(n.kind));
export const airborneTarget=(state,id)=>state.positions.some(p=>p.id===id&&surfacePosition(p))||
 state.hostNodes.some(n=>n.id===id&&n.kind==='host-reserve');
export const airVerbs=new Set(['take-flight','fly-to','land','capture-ground']);

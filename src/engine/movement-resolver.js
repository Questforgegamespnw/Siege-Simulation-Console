import {lightCoverage} from "../lib/light.js";
import {dawnstoneVerbs,canWorkObjective,dawnstoneState} from '../lib/dawnstone.js';
import {defaultGateRules as gateRules} from '../config/rules.js';
import {gateBreached,gateSlotOwner,gateIntegrity,isSiegeBeast} from '../lib/gate.js';
import {isHeroSuspended} from '../lib/hero-intervention.js';
import {isBallista,canBarrage,canVault,activeBoltAnchors} from '../lib/ballista.js';
import {activeMarks,validMark,isShroudArcher,isWraith,canFireShroudArrow} from '../lib/shroud.js';
import {isFlier,isAirborne,airAnchor,airLocation,canUseAirAnchor,airborneTarget,surfacePosition} from '../lib/flight.js';
import {ordinaryCombatProfile} from '../lib/unit-capabilities.js';
import {defaultRules} from '../config/rules.js';
import {validateZoneDeparture} from '../lib/macro-network.js';
import { validateHostStep, validateCoalitionRoute, reachableHostNodes } from '../lib/movement.js';
import { canClaimPosition } from '../lib/engagement.js';
import {isSingleEntity,isSupportTeam,occupiesConventionalHostSlot} from '../lib/unit-capabilities.js';
import {localPath,positionOccupancy} from '../lib/local-network.js';
import {positionState} from '../lib/position-state.js';

const reachableInteriorEntry = (state, topology, from) => reachableHostNodes(state,topology).has(from);

/** Resolve only declared movement; does not resolve siege combat, attacks, or attrition. */
export function resolveMovementPhase(state, orders, { fortress, routes, hostTopology, hostTypes, coalitionTypes, combatRules = defaultRules.combat }) {
  const single=u=>isSingleEntity(u,hostTypes);
  const occupiedFrontage=u=>occupiesConventionalHostSlot(u,hostTypes);
  const marks=activeMarks(state),bolts=activeBoltAnchors(state);
  const frontage = combatRules.conventionalAssaultSlotsPerOccupiedCoalitionPosition;
  const next = structuredClone(state);
  next.events ??= [];
  next.pendingOrders ??= [];
  next.phase += 1;
  delete next.gateStrikeId;
  next.dawnstoneActions=[];
  if(!gateSlotOwner(next))delete next.gateAttackerId;
  const positions = new Map(next.positions.map(p => [p.id, p]));
  const units = new Map(next.units.map(u => [u.id, u]));
  const moved = new Set();
  // The previous phase's marks are the only eligible leap anchors. Fire
  // intentions and arrival disruption never survive a phase boundary.
  next.shroudMarks=marks.filter(m=>validMark(next,m));next.shroudShots=[];next.wraithArrivals=[];next.boltAnchors=[];next.ballistaShots=[];
  // Capture commitment is phase-scoped; it never carries into the next phase.
  for (const unit of next.units) if (unit.action === 'capture') delete unit.action;
  const occupancy = id => next.units.filter(u => u.locationId === id && u.faction === 'coalition' && !isSupportTeam(u)&&u.cohesion>0).length;
  const capacity = id => positions.get(id)?.capacity;
  // Narrow rally exception: one fresh defender can enter an over-capacity
  // position containing broken allies AND active enemy occupants. Never displace
  // units already there; further reinforcements require ordinary free capacity.
  const rallyEntryAllowed=(unit,id)=>{
    const p=positions.get(id), status=positionState(next,id);
    if(!p||p.controller!==unit.faction||!status.contested)return false;
    if(status.effectiveDenial.includes(unit.faction))return false;
    if(!status.brokenDefenders.some(u=>u.faction===unit.faction))return false;
    return occupancy(id)===p.capacity;
  };
  const transfer = (unit, destination) => {
    if (capacity(destination) != null && unit.faction === 'coalition' && !isSupportTeam(unit) && occupancy(destination) >= capacity(destination) && !rallyEntryAllowed(unit,destination)) throw new Error('Destination at capacity');
    const from = unit.locationId; unit.locationId = destination;
    next.events.push({phase: next.phase, kind: 'movement', unitId: unit.id, from, to: destination});
  };
  // Previous-phase Coalition arrivals resolve before this phase's new orders.
  const pending = next.pendingOrders;
  next.pendingOrders = [];
  for (const item of pending) {
    if (item.arrivalPhase !== next.phase) {next.pendingOrders.push(item); continue;}
    const unit = units.get(item.unitId);
    if (!unit || unit.locationId !== (item.kind==='zone' ? `EN_ROUTE:${unit.id}` : item.from)) throw new Error('Pending movement origin mismatch');
    if(unit.faction==='host'&&unit.cohesion<=0){unit.locationId=item.from;continue;}
    if(isHeroSuspended(unit)){next.pendingOrders.push({...item,arrivalPhase:next.phase+1});continue;}
    if(item.kind==='zone') {
      const target=positions.get(item.to);
      const status=positionOccupancy(next,item.to);
      const defended=status.defendedBy.some(f=>f!==unit.faction);
      // Capacity/frontage applies to arriving faction, not the sum of opposing combatants.
      const physical=target.zone==='muster'||target.id==='DB';
      const count=next.units.filter(u=>u.locationId===item.to&&u.faction===unit.faction&&(unit.faction==='coalition'?!isSupportTeam(u):occupiedFrontage(u))&&u.cohesion>0).length;
      const counts=unit.faction==='coalition'?!isSupportTeam(unit):!single(unit);
      const cap=physical?target.capacity:(unit.faction==='host'?frontage:target.capacity);
      // Tunnel traffic physically reaches its entrance. Re-evaluate contact
      // on arrival rather than waiting forever on a stale departure flag.
      const tunnelContact=item.route==='tunnel'&&physical;
      const assault=tunnelContact?defended:item.assault;
      if((!tunnelContact&&defended!==!!item.assault)||(counts&&cap!=null&&count>=cap&&!rallyEntryAllowed(unit,item.to))) {
        next.pendingOrders.push({...item,arrivalPhase:next.phase+1});
        next.events.push({phase:next.phase,kind:'zone-arrival-blocked',unitId:unit.id,to:item.to});
        continue;
      }
      // Assault contact is not capture. Occupied enemy arrivals participate in ordinary combat.
      unit.locationId=item.to;
      next.events.push({phase:next.phase,kind:assault?'zone-assault-contact':'zone-arrival',unitId:unit.id,from:item.from,to:item.to,route:item.route});
    } else transfer(unit,item.to);
    moved.add(unit.id);
  }
  // Atomic local swaps: no transient vacancy, capacity overflow, or cohesion change.
  // A swap is resolved before combat and consumes both companies' movement for the phase.
  const swappedOrders = new Set();
  for (const [index,order] of orders.entries()) {
    if(order.kind !== 'local-swap') continue;
    const a=units.get(order.unitId), b=units.get(order.withUnitId);
    if(!a||!b||a.id===b.id)throw new Error('Swap requires two distinct existing companies');
    if(moved.has(a.id)||moved.has(b.id))throw new Error('Swap company already moved');
    if(a.faction!==b.faction)throw new Error('Swap requires allied companies');
    if(isAirborne(a)||isAirborne(b))throw Error('Airborne units cannot swap ground positions');
    if(isHeroSuspended(a)||isHeroSuspended(b))throw Error('Hero-engaged company cannot rotate');
    if(isBallista(a)||isBallista(b)||single(a)||single(b)||a.typeId==='brazier-keeper'||b.typeId==='brazier-keeper')throw new Error('Swap requires regular companies');
    if(a.cohesion<=0||b.cohesion<=0)throw new Error('Swap requires surviving companies');
    const pa=positions.get(a.locationId),pb=positions.get(b.locationId);
    if(!pa||!pb||pa.id===pb.id||pa.sectorId!==pb.sectorId)throw new Error('Swap requires distinct positions in same sector');
    if(positionOccupancy(next,pb.id).contested)throw new Error('Cannot swap into a contested reserve position');
    // The frontline may be actively contested: rotation must remain possible
    // under pressure. Ignore enemy contact at the two endpoints ONLY for path
    // validation; intervening compartments remain fully blocked.
    const pathState={...next,units:next.units.filter(u=>u.faction===a.faction||![pa.id,pb.id].includes(u.locationId)),positions:next.positions};
    const pathA=localPath(pathState,fortress,a,pb.id,{routes});
    const pathB=localPath(pathState,fortress,b,pa.id,{routes});
    const fromA=a.locationId,fromB=b.locationId;
    a.locationId=fromB;b.locationId=fromA;
    moved.add(a.id);moved.add(b.id);swappedOrders.add(index);
    next.events.push({phase:next.phase,kind:'local-swap',unitIds:[a.id,b.id],from:[fromA,fromB],to:[fromB,fromA],paths:[pathA,pathB]});
  }
  // Resolve ordinary moves before Wraith leaps so a newly arrived Keeper can deny the destination.
  const orderedEntries=[...orders.entries()].sort((a,b)=>Number(a[1].kind==="wraith-leap")-Number(b[1].kind==="wraith-leap"));
  for (const [orderIndex,order] of orderedEntries) {
    if(swappedOrders.has(orderIndex))continue;
    const unit = units.get(order.unitId);
    if (!unit) throw new Error(`Unknown unit ${order.unitId}`);
    if (moved.has(unit.id)) throw new Error(`Duplicate movement for ${unit.id}`);
    if(unit.faction==='host'&&unit.cohesion<=0)throw Error(isBallista(unit)?'Ballista action requires surviving battery':'Depleted Host unit cannot execute orders');
    if(isHeroSuspended(unit))throw Error('Hero-engaged Host unit cannot execute orders');
    if(isBallista(unit)&&(!['ballista-barrage','host-step'].includes(order.kind)||(order.kind==='host-step'&&!next.hostNodes.some(n=>n.id===order.to&&['approach','host-reserve'].includes(n.kind)))))throw Error('Equipment can only stage, return or barrage');
    if (unit.cohesion<=0 && (order.kind.startsWith('air-')||isFlier(unit))) throw Error('Flight requires surviving unit');
    if (isAirborne(unit)&&!['air-fly','air-land'].includes(order.kind)) throw Error('Airborne unit must land before ground action');
    if(dawnstoneVerbs.has(order.kind)){
      if(!canWorkObjective(next,unit,order.kind,order.to))throw Error('Dawnstone action requires eligible specialist at secured objective position');
      if(order.kind!=='profane-ward'&&next.dawnstoneActions.some(a=>a.kind===order.kind))throw Error('Dawnstone objective work slot occupied');
      const track=order.kind==='corrupt-dawnstone'?dawnstoneState(next).corruption:order.kind==='damage-dawnstone'?dawnstoneState(next).demolition:null;
      if(track&&track.unitId!==unit.id&&next.units.some(u=>u.id===track.unitId&&u.cohesion>0&&u.locationId===track.positionId)&&next.standingOrders?.some(o=>o.status==='active'&&o.verb===order.kind&&o.unitIds.includes(track.unitId)))throw Error('Dawnstone objective work slot occupied');
      next.dawnstoneActions.push({kind:order.kind,unitId:unit.id,to:order.to});
    }else if(order.kind==='batter-gate'){
      if(!isSiegeBeast(unit)||unit.locationId!==gateRules.approachId||order.to!==gateRules.approachId||gateIntegrity(next)<=0||!positions.has(gateRules.entryId))throw Error('Gate attack requires surviving Siege Beast at gate approach and intact gate');
      if(next.gateStrikeId||next.gateAttackerId&&next.gateAttackerId!==unit.id)throw Error('Gate attack frontage occupied');
      next.gateAttackerId=unit.id;next.gateStrikeId=unit.id;
    }else if(order.kind==='gate-entry'){
      if(unit.faction!=='host'||!gateBreached(next)||unit.locationId!==gateRules.approachId||order.to!==gateRules.entryId||!hostTopology.edges.some(e=>e.kind==='gate-breach'&&e.from===unit.locationId&&e.to===order.to))throw Error('Gate entry requires breached gate and mapped access');
      if(!single(unit)&&next.units.filter(u=>occupiedFrontage(u)&&u.locationId===order.to).length>=frontage)throw Error('Gate entry frontage limit');
      transfer(unit,order.to);
      next.events.push({phase:next.phase,kind:'interior-assault-contact',unitId:unit.id,positionId:order.to});
    }else if(order.kind==='ballista-barrage'){
      if(!canBarrage(next,unit,order.to))throw Error('Ballista barrage requires a surviving battery staged in the target outer position sector');
      next.ballistaShots.push({unitId:unit.id,positionId:order.to});
    }else if(order.kind==='black-knight-vault'){
      if(!canVault(next,unit,order.to))throw Error('Black Knight vault requires approach or climb in target sector');
      if(!bolts.some(b=>b.positionId===order.to))throw Error('Black Knight vault requires active bolt anchor from preceding phase');
      const from=unit.locationId;unit.locationId=order.to;
      next.events.push({phase:next.phase,kind:'black-knight-vault',unitId:unit.id,from,to:order.to,positionId:order.to});
    }else if(order.kind==='shroud-arrow'){
      const target=units.get(order.to);
      if(!isShroudArcher(unit)||!canFireShroudArrow(next,unit,target))throw Error('Shroud arrow requires living defender in same sector as staged archer');
      if(!ordinaryCombatProfile(unit,{hostTypes,coalitionTypes})||!ordinaryCombatProfile(target,{hostTypes,coalitionTypes}))throw Error('Shroud arrow requires complete combat profile');
      if(next.pendingOrders.some(p=>p.unitId===unit.id))throw Error('Shroud arrow unavailable during transit');
      next.shroudShots.push({archerId:unit.id,targetUnitId:target.id});
    }else if(order.kind==='wraith-leap'){
      if(!isWraith(unit)||unit.cohesion<=0||next.pendingOrders.some(p=>p.unitId===unit.id))throw Error('Wraith leap requires surviving Wraith outside transit');
      if(!marks.some(m=>m.positionId===order.to))throw Error('Wraith leap requires active Shroud Arrow mark');
      if(lightCoverage(next).has(order.to)){next.events.push({phase:next.phase,kind:'wraith-leap-blocked',unitId:unit.id,positionId:order.to,reason:'consecrated-light'});continue;}
      if(unit.locationId===order.to)throw Error('Wraith already at leap destination');
      const origin=positions.get(unit.locationId),node=hostTopology.nodes.find(n=>n.id===unit.locationId);
      if(!surfacePosition(origin)&&!['host-reserve','approach','climbing'].includes(node?.kind))throw Error('Wraith leap requires surface or exterior origin');
      const from=unit.locationId;unit.locationId=order.to;unit.leapEntryPositionId=order.to;
      next.wraithArrivals.push({unitId:unit.id,positionId:order.to,markedUnitIds:[...new Set(marks.filter(m=>m.positionId===order.to).map(m=>m.targetUnitId))]});
      next.events.push({phase:next.phase,kind:'wraith-leap',unitId:unit.id,from,to:order.to,positionId:order.to});
    }else if (order.kind.startsWith('air-')) {
      if(!isFlier(unit)||!ordinaryCombatProfile(unit,{hostTypes,coalitionTypes}))throw Error('Flight requires complete flying combat profile');
      if(next.pendingOrders.some(p=>p.unitId===unit.id))throw Error('Flight unavailable during ground transit');
      const anchor=airAnchor(unit);
      let destination;
      if(order.kind==='air-takeoff'){
        if(anchor||order.to!==unit.locationId||!canUseAirAnchor(next,unit.locationId))throw Error('Takeoff requires accessible surface');
        destination=airLocation(unit.locationId);
      }else if(order.kind==='air-fly'){
        if(!anchor||!airborneTarget(next,order.to)||anchor===order.to)throw Error('Flight requires a different valid surface target');
        destination=airLocation(order.to);
      }else if(order.kind==='air-land'){
        if(!anchor||order.to!==anchor||!canUseAirAnchor(next,anchor))throw Error('Landing requires current air anchor');
        const target=positions.get(anchor);
        if(surfacePosition(target)&&!single(unit)&&next.units.filter(u=>u.faction==='host'&&occupiedFrontage(u)&&u.locationId===anchor&&u.cohesion>0).length>=frontage)throw Error('Host landing frontage limit');
        destination=anchor;
      }else throw Error('Unknown flight action');
      const from=unit.locationId;
      unit.locationId=destination;
      next.events.push({phase:next.phase,kind:order.kind,unitId:unit.id,from,to:destination,positionId:order.to});
    } else if (order.kind === 'host-capture') {
      if (unit.faction !== 'host') throw new Error('Capture requires Host unit');
      const position = positions.get(order.to);
      if (!position || !['outer','inner','single'].includes(position.zone) || position.controller !== 'coalition') throw new Error('Capture requires a Coalition-controlled defensive position');
      if (unit.locationId !== order.to) throw new Error('Capture requires physical presence at position');
      if (!canClaimPosition(next, order.to, 'host')) throw new Error('Effective defenders deny capture');
      if (next.units.some(other => other.id !== unit.id && other.action === 'capture' && other.locationId === order.to)) throw new Error('Position already has a capturing company');
      unit.action = 'capture';
      next.events.push({phase:next.phase,kind:'capture-committed',unitId:unit.id,positionId:order.to});
    } else if (order.kind === 'local-move' || order.kind === 'local-assault') {
      const assault=order.kind==='local-assault';
      const path=localPath(next,fortress,unit,order.to,{assault,routes});
      const target=positions.get(order.to);
      const status=positionOccupancy(next,order.to);
      const defended=status.defendedBy.some(f=>f!==unit.faction);
      if(assault && !defended) throw new Error('Local assault requires an effective enemy defender');
      if(!assault && defended) throw new Error('Defended destination requires assault');
      if(unit.faction==='coalition' && !assault && target.controller==='host') throw new Error('Host-controlled destination requires counterattack');
      if(unit.faction==='host'&&!single(unit)&&next.units.filter(u=>u.faction==='host'&&occupiedFrontage(u)&&u.locationId===order.to&&u.cohesion>0).length>= (target.zone==='muster'?target.capacity:frontage)) throw new Error('Host local destination capacity/frontage');
      if(unit.faction==='coalition'&&!isSupportTeam(unit)&&occupancy(order.to)>=target.capacity&&!rallyEntryAllowed(unit,order.to))throw new Error('Destination at capacity');
      transfer(unit,order.to);
      next.events.push({phase:next.phase,kind:assault?'local-assault-contact':'local-reposition',unitId:unit.id,path});
    } else if (order.kind === 'zone-move') {
      if(!hostTopology && !fortress)throw new Error('Missing movement configuration');
      const topology=routes.macroTopology;
      if(!topology)throw new Error('Macro topology required for zone movement');
      const {fromZone,toZone}=validateZoneDeparture(next,fortress,topology,unit,order,routes);
      const from=unit.locationId;
      unit.locationId=`EN_ROUTE:${unit.id}`;
      next.pendingOrders.push({kind:'zone',unitId:unit.id,from,to:order.to,route:order.route,assault:!!order.assault,arrivalPhase:next.phase+1});
      next.events.push({phase:next.phase,kind:'zone-departure',unitId:unit.id,from,to:order.to,fromZone,toZone,route:order.route});
    } else if (order.kind === 'coalition-route') {
      const route = validateCoalitionRoute(next, routes, unit, order.to);
      if (route.travelPhases !== 1) throw new Error('Only one-phase routes supported');
      next.pendingOrders.push({unitId: unit.id, from: unit.locationId, to: order.to, arrivalPhase: next.phase + 1});
      next.events.push({phase: next.phase, kind: 'movement-queued', unitId: unit.id, to: order.to});
    } else if (order.kind === 'coalition-local') {
      if (unit.faction !== 'coalition') throw new Error('Wrong faction');
      const valid = routes.localAccess.some(a => a.fromPositionId === unit.locationId && a.toPositionIds.includes(order.to));
      if (!valid) throw new Error('No local muster access');
      if (positions.get(order.to)?.controller !== 'coalition') throw new Error('Not Coalition-controlled');
      transfer(unit, order.to);
    } else if (order.kind === 'host-step') {
      validateHostStep(next, hostTopology, unit, order.to);
      const hostDestination = positions.get(order.to);
      if (['outer','inner'].includes(hostDestination?.zone) && !single(unit) && next.units.filter(u => u.faction === 'host' && occupiedFrontage(u) && u.locationId === order.to).length >= frontage) throw new Error(`Host wall-contact frontage limit (${frontage})`);
      const targetNode = hostTopology.nodes.find(n => n.id === order.to);
      if (targetNode?.capacity != null && !single(unit) && next.units.filter(u => occupiedFrontage(u) && u.locationId === order.to).length >= targetNode.capacity) throw new Error('Host passage capacity limit');
      if (targetNode?.kind === 'climbing' && !single(unit) && next.units.filter(u=>u.faction==='host'&&u.locationId===order.to&&occupiedFrontage(u)).length >= frontage) throw new Error(`Host assault frontage limit (${frontage})`);
      transfer(unit, order.to);
    } else if (order.kind === 'host-assault-contact') {
      // Physical melee contact is NOT capture. A Host unit enters a wall position
      // from its matching climb node; ownership remains unchanged until claimed.
      if (unit.faction !== 'host') throw new Error('Assault contact requires Host unit');
      const position = positions.get(order.to);
      if (!position || position.zone !== 'outer' || position.controller !== 'coalition') throw new Error('Assault contact requires Coalition outer wall');
      const edge = hostTopology.edges.find(e => e.from === unit.locationId && e.to === order.to && e.kind === 'assault-entry');
      if (!edge) throw new Error('Assault contact requires matching climb access');
      if (!single(unit) && next.units.filter(u => u.faction === 'host' && u.locationId === order.to && occupiedFrontage(u)).length >= frontage) throw new Error(`Host wall-contact frontage limit (${frontage})`);
      transfer(unit, order.to);
      next.events.push({phase:next.phase,kind:'assault-contact',unitId:unit.id,positionId:order.to});
    } else if (order.kind === 'host-assault-inner') {
      if (unit.faction !== 'host') throw new Error('Inner assault requires Host unit');
      const position = positions.get(order.to);
      if (!position || position.zone !== 'inner' || position.controller !== 'coalition') throw new Error('Inner assault requires Coalition inner position');
      if (!hostTopology.edges.some(e => e.from === unit.locationId && e.to === order.to && e.kind === 'interior-assault-entry')) throw new Error('Inner assault requires physical passage');
      if (!reachableInteriorEntry(next, hostTopology, unit.locationId)) throw new Error('Inner assault requires captured, uncontested corridor');
      if (!single(unit) && next.units.filter(u => u.faction === 'host' && occupiedFrontage(u) && u.locationId === order.to).length >= frontage) throw new Error(`Host inner-contact frontage limit (${frontage})`);
      transfer(unit, order.to);
      next.events.push({phase:next.phase,kind:'interior-assault-contact',unitId:unit.id,positionId:order.to});
    } else if (order.kind === 'host-claim') {
      if (unit.faction !== 'host') throw new Error('Wrong faction');
      const position = positions.get(order.to);
      if (!position || position.controller !== 'coalition') throw new Error('Not a Coalition-held position');
      if (position.zone !== 'outer') throw new Error('Inner access unresolved');
      const edge = hostTopology.edges.find(e => e.from === unit.locationId && e.to === order.to && e.kind === 'assault-entry');
      if (!edge) throw new Error('Must reach climbing stage before claim');
      if (!canClaimPosition(next, order.to, 'host')) throw new Error('Defenders hold position; combat required');
      if(!single(unit)&&next.units.filter(u=>occupiedFrontage(u)&&u.locationId===order.to).length>=frontage)throw new Error('Host wall-contact frontage limit');
      position.controller = 'host';
      transfer(unit, order.to);
      next.events.push({phase: next.phase, kind: 'position-claimed', positionId: order.to, faction: 'host'});
    } else if (order.kind === 'coalition-counterattack') {
      if (unit.faction !== 'coalition') throw new Error('Counterattack requires Coalition unit');
      const target = positions.get(order.to);
      if (!target || target.controller !== 'host') throw new Error('Counterattack requires Host-controlled position');
      // Entry must be physically adjacent to a Coalition-controlled position, or an existing contested foothold.
      const from = positions.get(unit.locationId);
      const local = from?.sectorId === target.sectorId && from?.controller === 'coalition';
      if (!local && unit.locationId !== order.to) throw new Error('No physical counterattack access');
      target.controlChallenge = true;
      target.contested = true; // legacy challenge alias for saved states
      next.events.push({phase: next.phase, kind: 'position-contested', positionId: target.id, faction: 'coalition'});
      // A counterattack is an engagement declaration, not an instant capture.
    } else if (order.kind === 'coalition-reclaim') {
      if (unit.faction !== 'coalition') throw new Error('Reclaim requires Coalition unit');
      const target = positions.get(order.to);
      if (!target || target.controller !== 'host' || !positionState(next,order.to).controlChallenge) throw new Error('Reclaim requires contested Host position');
      if (!canClaimPosition(next, order.to, 'coalition')) throw new Error('Host defenders hold position; combat required');
      const from = positions.get(unit.locationId);
      if (!(from?.sectorId === target.sectorId && from?.controller === 'coalition') && unit.locationId !== order.to) throw new Error('No physical reclaim access');
      transfer(unit, order.to);
      target.controller = 'coalition';
      target.controlChallenge = false;
      target.contested = false;
      next.events.push({phase: next.phase, kind: 'position-claimed', positionId: order.to, faction: 'coalition'});
    } else throw new Error(`Unsupported movement order ${order.kind}`);
    moved.add(unit.id);
  }
  for(const u of next.units)if(u.leapEntryPositionId&&u.locationId!==u.leapEntryPositionId)delete u.leapEntryPositionId;
  return next;
}

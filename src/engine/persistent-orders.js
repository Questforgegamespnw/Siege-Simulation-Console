import {dawnstoneVerbs,dawnstonePositions,canObjectiveVerb,canWorkObjective,objectiveOrderComplete} from '../lib/dawnstone.js';
import {defaultGateRules as gateRules} from '../config/rules.js';
import {gateExists,gateIntegrity,gateSlotOwner,isSiegeBeast} from '../lib/gate.js';
import {prepareHeroPhase,isHeroSuspended} from '../lib/hero-intervention.js';
import {ballistaVerbs,isBallista,isBlackKnight,outerTarget,canBarrage,canVault,activeBoltAnchors} from '../lib/ballista.js';
import {shroudVerbs,isShroudArcher,isWraith,activeMarks,canFireShroudArrow} from '../lib/shroud.js';
import {airVerbs,isFlier,isAirborne,airborneTarget,surfacePosition} from '../lib/flight.js';
import {planFlight,flightComplete} from './flight-planner.js';
import {resolveSiegePhase} from './phase-resolver.js';
import {ORDER_PLAN_AUTHORIZATION} from './order-plan-authorization.js';
import {resolveMovementPhase} from './movement-resolver.js';
import {assaultTargets,isAssaultVerb,assaultTarget,planSectorAssault} from './sector-assault-planner.js';
import {allocateFormationTargets,formationLine,isFormation,formationRouteAvailable} from './formation-deployment.js';
import {planHostStaging,stagingComplete} from './host-staging-planner.js';
import {canGroundAssault,isSupportTeam,ordinaryCombatProfile} from '../lib/unit-capabilities.js';
import {positionState} from '../lib/position-state.js';
import {routeCandidates} from './standing-route-planner.js';

// Commands express intent. Only the movement resolver can authorize an action.
const verbs=new Set(['hold-position','assault-east-wall','assault-sector','deploy-sector','return-nexus','reinforce','withdraw','rotate','batter-gate','stage-gate',...dawnstoneVerbs,...airVerbs,...shroudVerbs,...ballistaVerbs]);
const company=(s,id)=>s.units.find(u=>u.id===id);
// Translate authoritative resolver failures into stable, actionable diagnostics.
function movementRejection(error){
  const message=String(error?.message??error);
  if(/Destination at capacity|capacity\/frontage/i.test(message))return 'destination-at-capacity';
  if(/frontage|slots/i.test(message))return 'frontage-full';
  if(/denied|defended|enemy|counterattack/i.test(message))return 'enemy-denial';
  if(/path|reachable|connected|route|adjacen|access/i.test(message))return 'no-local-path';
  if(/contested/i.test(message))return 'contested-position';
  return 'movement-rejected';
}
function detach(next,ids){
  const selected=new Set(ids);
  next.standingOrders=(next.standingOrders??[]).map(o=>{
    const remaining={...o,unitIds:o.unitIds.filter(id=>!selected.has(id))};
    if(o.formationTargets)remaining.formationTargets=Object.fromEntries(Object.entries(o.formationTargets).filter(([id])=>!selected.has(id)));
    return remaining;
  }).filter(o=>o.unitIds.length);
  for(const id of ids)delete next.companyOverrides?.[id];
  if(!gateSlotOwner(next))delete next.gateAttackerId;
}
/** Newest explicit command wins per company. `replace` remains accepted for older callers. */
export function issueStandingOrder(state,{id,faction,unitIds,verb,targetId,pairs,deploymentMode},options={}){
  if(!id||!['host','coalition'].includes(faction)||!verbs.has(verb))throw Error('Invalid standing order');
  if(!Array.isArray(unitIds)||!unitIds.length||new Set(unitIds).size!==unitIds.length)throw Error('Standing order requires unique assigned units');
  const next=structuredClone(state);next.standingOrders??=[];next.companyOverrides??={};
  if(next.standingOrders.some(o=>o.id===id))throw Error('Duplicate order id');
  for(const unitId of unitIds){
    const u=company(next,unitId);
    if(!u||u.faction!==faction)throw Error(`Order company/faction mismatch: ${unitId}`);
    if(dawnstoneVerbs.has(verb)&&!canObjectiveVerb(u,verb))throw Error('Selected unit cannot execute this Dawnstone ability');
    if(verb==='batter-gate'&&!isSiegeBeast(u))throw Error('Gate attack requires Siege Beast');
    if(verb==='stage-gate'&&(u.faction!=='host'||isBallista(u)||isFlier(u)))throw Error('Gate staging requires grounded Host combat unit');
    if(verb==='ballista-barrage'&&!isBallista(u))throw Error('Barrage requires Ballista battery');
    if(verb==='black-knight-vault'&&!isBlackKnight(u))throw Error('Vault requires Black Knight');
    if(verb==='shroud-arrow'&&!isShroudArcher(u))throw Error('Shroud arrow requires Shroud Archer');
    if(verb==='wraith-leap'&&!isWraith(u))throw Error('Wraith leap requires Wraith');
    if(airVerbs.has(verb)&&!isFlier(u))throw Error('Flight commands require flying units');
    if(verb==='capture-ground'&&(isAirborne(u)||!next.positions.some(p=>p.id===u.locationId&&surfacePosition(p))))throw Error('Ground capture requires a landed unit at a defensive position');
    if(isAirborne(u)&&!['hold-position','fly-to','land'].includes(verb))throw Error('Airborne unit must land before ground action');
    if(isAssaultVerb(verb)&&!canGroundAssault(u))throw Error('Unit cannot execute ordinary ground assault');
  }
  if(dawnstoneVerbs.has(verb)&&(!dawnstonePositions(next).some(p=>p.id===targetId)||unitIds.length!==1))throw Error('Dawnstone ability requires one specialist and a defensive position');
  if(['batter-gate','stage-gate'].includes(verb)){if(!gateExists(next))throw Error('Gate approach not mapped');targetId=gateRules.approachId;}
  if(ballistaVerbs.has(verb)&&!outerTarget(next,targetId))throw Error('Barrage/vault requires outer defensive position');
  if(verb==='shroud-arrow'&&!(company(next,targetId)?.faction==='coalition'&&company(next,targetId)?.cohesion>0))throw Error('Living Coalition target required');
  if(verb==='wraith-leap'&&!next.positions.some(p=>p.id===targetId&&surfacePosition(p)))throw Error('Valid surface leap target required');
  if(verb==='fly-to'&&!airborneTarget(next,targetId))throw Error('Valid surface flight target required');
  if(['deploy-sector','return-nexus'].includes(verb)){
    if(faction!=='host')throw Error('Host staging requires Host units');
    if(verb==='deploy-sector'&&!assaultTargets(next).includes(targetId))throw Error('Valid fortress sector required');
    if(verb==='return-nexus')targetId=next.hostNodes.find(n=>n.kind==='host-reserve')?.id;
  }
  if(isAssaultVerb(verb)){
    if(verb==='assault-east-wall'&&targetId!==undefined&&targetId!=='east-wall')throw Error('Legacy East Wall order requires East Wall target');
    targetId=assaultTarget({verb,targetId});
    if(!assaultTargets(next).includes(targetId))throw Error('Valid fortress sector required');
  }
  if(['reinforce','withdraw','rotate'].includes(verb)&&faction!=='coalition')throw Error('Coalition executor required');
  if(['reinforce','withdraw'].includes(verb)&&!next.positions.some(p=>p.id===targetId))throw Error('Target position required');
  if(deploymentMode!==undefined&&!['exact','formation'].includes(deploymentMode))throw Error('Unknown deployment mode');
  if(deploymentMode==='formation'){
    if(verb!=='reinforce'||faction!=='coalition'||!formationLine(next.positions.find(p=>p.id===targetId)))throw Error('Formation deployment requires a defensive line reinforcement');
    if(unitIds.some(id=>isSupportTeam(company(next,id))))throw Error('Formation deployment requires regular companies; support uses exact positions');
  }
  if(verb==='rotate'){
    if(unitIds.some(id=>isSupportTeam(company(next,id))))throw Error('Rotate requires regular companies');
    if(!Array.isArray(pairs)||!pairs.length||pairs.some(p=>!Array.isArray(p)||p.length!==2||p[0]===p[1]||p.some(id=>!unitIds.includes(id))))throw Error('Rotate requires assigned company pairs');
    if(new Set(pairs.flat()).size!==pairs.flat().length||new Set(pairs.flat()).size!==unitIds.length)throw Error('Each rotate company must appear in exactly one pair');
  }
  detach(next,unitIds);
  const anchors=Object.fromEntries(unitIds.map(id=>[id,company(next,id).locationId]));
  next.commandSequence=(next.commandSequence??0)+1;
  next.standingOrders.push({id,faction,unitIds:[...unitIds],verb,targetId,pairs:structuredClone(pairs??[]),anchors,routeVisited:{},status:'active',sequence:next.commandSequence,...(deploymentMode==='formation'?{deploymentMode,formationTargets:{}}:{})});
  return next;
}
export function cancelStandingOrder(state,id){const next=structuredClone(state);next.standingOrders=(next.standingOrders??[]).filter(o=>o.id!==id);if(!gateSlotOwner(next))delete next.gateAttackerId;return next;}
/** A new individual instruction supersedes the company's previous batch assignment. */
export function setCompanyOverride(state,unitId,order){
  if(!company(state,unitId))throw Error('Unknown company');
  if(order!==null&&(order.unitId!==unitId||!order.kind))throw Error('Invalid company override');
  const next=structuredClone(state);next.companyOverrides??={};
  if(order===null)delete next.companyOverrides[unitId];
  else {detach(next,[unitId]);next.commandSequence=(next.commandSequence??0)+1;next.companyOverrides[unitId]={...structuredClone(order),sequence:next.commandSequence};}
  return next;
}
export function planPersistentOrders(state,config){
  state=prepareHeroPhase(state);
  const accepted=[],blocked=[],assigned=new Set();
  let lastRejection=null;
  const validate=order=>{
    if(assigned.has(order.unitId)||(order.withUnitId&&assigned.has(order.withUnitId)))return false;
    try{resolveMovementPhase(state,[...accepted,order],config);return true;}catch(error){lastRejection=movementRejection(error);return false;}
  };
  const accept=order=>{lastRejection=null;if(!validate(order))return false;accepted.push(order);assigned.add(order.unitId);if(order.withUnitId)assigned.add(order.withUnitId);return true;};
  for(const [unitId,order] of Object.entries(state.companyOverrides??{})){
    if(!company(state,unitId)||company(state,unitId).cohesion<=0)continue;
    if(isHeroSuspended(company(state,unitId))){blocked.push({unitId,orderId:`override:${order.sequence??0}`,reason:'hero-engaged'});continue;}
    if(!accept(order))blocked.push({unitId,orderId:`override:${order.sequence??0}`,reason:lastRejection??'override-not-legal'});
  }
  const standings=[...(state.standingOrders??[])].sort((a,b)=>(b.sequence??0)-(a.sequence??0));
  const {allocated,slots}=allocateFormationTargets(state,config,standings);
  for(const standing of standings){
    if(standing.status!=='active')continue;
    const available=standing.unitIds.filter(id=>!assigned.has(id)&&!(id in (state.companyOverrides??{}))&&company(state,id)?.cohesion>0);
    for(const id of available.filter(id=>isHeroSuspended(company(state,id))))blocked.push({unitId:id,orderId:standing.id,reason:'hero-engaged'});
    const eligible=available.filter(id=>!isHeroSuspended(company(state,id)));
    if(standing.verb==='hold-position'){
      for(const id of eligible)if(company(state,id).locationId!==standing.anchors[id])blocked.push({unitId:id,reason:'hold-anchor-displaced'});
    }else if(dawnstoneVerbs.has(standing.verb)){
      for(const id of eligible){
        if(objectiveOrderComplete(state,standing))continue;
        const u=company(state,id);
        if(!canWorkObjective(state,u,standing.verb,standing.targetId)){blocked.push({unitId:id,reason:'dawnstone-access-required'});continue;}
        if(!accept({kind:standing.verb,unitId:id,to:standing.targetId}))blocked.push({unitId:id,reason:lastRejection??'movement-rejected'});
      }
    }else if(['batter-gate','stage-gate'].includes(standing.verb)){
      for(const id of eligible){
        const u=company(state,id),nexus=config.hostTopology.nexusId;
        if(standing.verb==='batter-gate'&&gateIntegrity(state)===0)continue;
        if(u.locationId===gateRules.approachId){
          if(standing.verb==='stage-gate')continue;
          if((gateSlotOwner(state)&&gateSlotOwner(state).id!==id)||accepted.some(o=>o.kind==='batter-gate')){blocked.push({unitId:id,reason:'gate-frontage-occupied'});continue;}
          if(!accept({kind:'batter-gate',unitId:id,to:gateRules.approachId}))blocked.push({unitId:id,reason:lastRejection??'movement-rejected'});
        }else if(u.locationId===nexus){
          if(accepted.filter(o=>o.kind==='host-step'&&company(state,o.unitId)?.locationId===nexus).length>=3)continue;
          if(!accept({kind:'host-step',unitId:id,to:gateRules.approachId}))blocked.push({unitId:id,reason:lastRejection??'movement-rejected'});
        }else{
          const reverse=config.hostTopology.edges.filter(e=>e.to===u.locationId&&e.bidirectional&&['climb','exterior-approach'].includes(e.kind));
          if(!reverse.some(e=>accept({kind:'host-step',unitId:id,to:e.from})))blocked.push({unitId:id,reason:'exterior-return-unavailable'});
        }
      }
    }else if(ballistaVerbs.has(standing.verb)){
      for(const id of eligible){
        const u=company(state,id),to=standing.targetId;
        if(standing.verb==='black-knight-vault'){
          if(u.locationId===to)continue;
          if(!canVault(state,u,to)){blocked.push({unitId:id,reason:'vault-approach-required'});continue;}
          if(!activeBoltAnchors(state).some(b=>b.positionId===to)){blocked.push({unitId:id,reason:'bolt-anchor-required'});continue;}
        }else if(!canBarrage(state,u,to)){blocked.push({unitId:id,reason:'ballista-out-of-coverage'});continue;}
        if(!accept({kind:standing.verb,unitId:id,to}))blocked.push({unitId:id,reason:lastRejection??'movement-rejected'});
      }
    }else if(shroudVerbs.has(standing.verb)){
      for(const id of eligible){
        const u=company(state,id);
        if(standing.verb==='wraith-leap'&&u.locationId===standing.targetId)continue;
        if(standing.verb==='shroud-arrow'&&company(state,standing.targetId)?.cohesion<=0)continue;
        if(standing.verb==='wraith-leap'&&!activeMarks(state).some(m=>m.positionId===standing.targetId)){
          blocked.push({unitId:id,reason:'shroud-mark-required'});continue;
        }
        if(standing.verb==='shroud-arrow'&&(!ordinaryCombatProfile(u,config)||!ordinaryCombatProfile(company(state,standing.targetId),config))){blocked.push({unitId:id,reason:'combat-profile-incomplete'});continue;}
        if(standing.verb==='shroud-arrow'&&!canFireShroudArrow(state,u,company(state,standing.targetId))){
          blocked.push({unitId:id,reason:'shroud-arrow-out-of-coverage'});continue;
        }
        if(!accept({kind:standing.verb,unitId:id,to:standing.targetId}))blocked.push({unitId:id,reason:lastRejection??'movement-rejected'});
      }
    }else if(airVerbs.has(standing.verb)){
      blocked.push(...planFlight(state,config,standing,eligible,{accept,lastReason:()=>lastRejection}));
    }else if(isAssaultVerb(standing.verb)){
      blocked.push(...planSectorAssault(state,config,standing,eligible,{accepted,accept,lastReason:()=>lastRejection}));
    }else if(['deploy-sector','return-nexus'].includes(standing.verb)){
      blocked.push(...planHostStaging(state,config,standing,eligible,{accepted,accept,lastReason:()=>lastRejection}));
    }else if(['reinforce','withdraw'].includes(standing.verb)){
      const formation=isFormation(standing),targets=allocated[standing.id]??{};
      const anchor=state.positions.find(p=>p.id===standing.targetId);
      const stage=state.positions.find(p=>p.sectorId===anchor?.sectorId&&p.zone==='muster');
      const allAllocatedArrived=Object.values(allocated).every(map=>Object.entries(map).every(([id,to])=>
        state.positions.find(p=>p.id===to)?.sectorId!==anchor?.sectorId||company(state,id)?.locationId===to));
      // Even a fully fallen line can be approached at its muster. With no
      // reservations to service, hostile muster contact may use both slots.
      const stageContact=stage&&positionState(state,stage.id,config.controlRules).occupants.some(u=>u.faction==='host');
      const noLineReservations=Object.values(allocated).every(map=>Object.values(map).every(to=>state.positions.find(p=>p.id===to)?.sectorId!==anchor?.sectorId));
      const contestedStaging=stageContact&&noLineReservations;
      const stageOverflowAllowed=stage&&allAllocatedArrived&&!standings.some(o=>o.status==='active'&&!isFormation(o)&&['reinforce','withdraw'].includes(o.verb)&&state.positions.find(p=>p.id===o.targetId)?.sectorId===anchor?.sectorId&&o.unitIds.some(id=>company(state,id)?.cohesion>0&&company(state,id)?.locationId!==o.targetId));
      // Assigned line members move first. Overflow can stage only when it will
      // not consume the muster capacity needed by the assigned companies.
      const ordered=formation?[...eligible].sort((a,b)=>Number(!!targets[b])-Number(!!targets[a])):eligible;
      for(const id of ordered){
        const u=company(state,id);
        if(u.locationId===`EN_ROUTE:${id}`||state.pendingOrders?.some(p=>p.unitId===id))continue;
        const final=formation?targets[id]:standing.targetId;
        const overflow=formation&&!final;
        const targetId=overflow?(stageOverflowAllowed?stage?.id:null):final;
        if(!targetId||u.locationId===targetId){if(overflow)blocked.push({unitId:id,reason:'formation-line-full'});continue;}
        const destination=state.positions.find(p=>p.id===targetId),origin=state.positions.find(p=>p.id===u.locationId);
        lastRejection=null;
        if(!origin||!destination){if(!overflow)blocked.push({unitId:id,reason:'route-not-legal'});continue;}
        const candidates=routeCandidates(state,u,targetId,config,{avoidZones:standing.routeVisited?.[id]??[],shortestOnly:formation});
        const eligibleCandidate=o=>{
          if(formation){
            if(overflow&&o.to===stage?.id){
              const staged=state.units.filter(x=>x.faction==='coalition'&&!isSupportTeam(x)&&x.cohesion>0&&x.locationId===stage.id).length+
                (state.pendingOrders??[]).filter(p=>p.to===stage.id&&company(state,p.unitId)?.faction==='coalition'&&!isSupportTeam(company(state,p.unitId))).length+
                accepted.filter(a=>a.to===stage.id&&company(state,a.unitId)?.faction==='coalition'&&!isSupportTeam(company(state,a.unitId))).length;
              if(staged>=Math.max(0,stage.capacity-(contestedStaging?0:1)))return false;
            }
            return formationRouteAvailable(state,u,o,accepted,slots);
          }
          // Existing explicit orders retain exact intent, but must not consume
          // a slot reserved by another active formation.
          const reserved=Object.values(allocated).some(m=>Object.entries(m).some(([other,p])=>other!==id&&p===o.to));
          return !reserved||formationRouteAvailable(state,u,o,accepted,slots);
        };
        const options=candidates.filter(eligibleCandidate);
        if(!options.some(accept))
          blocked.push({unitId:id,reason:overflow?'formation-line-full':formation?'formation-route-wait':candidates.length&&!options.length?'formation-slot-reserved':lastRejection??'no-route-candidate'});
      }
    }else if(standing.verb==='rotate'){
      for(const [a,b] of standing.pairs){
        if(!eligible.includes(a)||!eligible.includes(b)){if(eligible.includes(a)||eligible.includes(b))blocked.push({unitId:a,withUnitId:b,reason:'rotation-pair-superseded'});continue;}
        if(!accept({kind:'local-swap',unitId:a,withUnitId:b}))blocked.push({unitId:a,withUnitId:b,reason:lastRejection==='movement-rejected'?'rotation-not-legal':(lastRejection??'rotation-not-legal')});
      }
    }
  }
  // Associate each blockage with the instruction that owns the company.
  // Reissuing a new order should produce a fresh diagnostic, even if the
  // physical obstruction and reason remain unchanged.
  for(const item of blocked){
    if(item.orderId)continue;
    const owner=(state.standingOrders??[]).find(o=>o.status==='active'&&o.unitIds.includes(item.unitId));
    if(owner)item.orderId=owner.id;
  }
  return {orders:accepted,blocked,formationTargets:allocated};
}
export function resolveOrderedSiegePhase(state,config){
  const plan=planPersistentOrders(state,config);
  const result=resolveSiegePhase(state,plan.orders,config,ORDER_PLAN_AUTHORIZATION);
  result.state.standingOrders??=[];result.state.companyOverrides??={};
  for(const standing of result.state.standingOrders){
    if(standing.status!=='active')continue;
    if(isFormation(standing))standing.formationTargets=plan.formationTargets[standing.id]??{};
    // A standing order remembers the macro zones already departed during its
    // lifetime. Detours cannot bounce straight back into a blocked shortest hop.
    standing.routeVisited??={};
    for(const event of result.state.events){
      if(event.phase!==result.state.phase||event.kind!=='zone-departure'||!standing.unitIds.includes(event.unitId))continue;
      const visited=standing.routeVisited[event.unitId]??=[];
      if(!visited.includes(event.fromZone))standing.routeVisited[event.unitId]=[...visited,event.fromZone];
    }
    if(standing.unitIds.every(id=>company(result.state,id)?.cohesion<=0)){standing.status='exhausted';continue;}
    if(dawnstoneVerbs.has(standing.verb)&&objectiveOrderComplete(result.state,standing))standing.status='fulfilled';
    if(standing.verb==='batter-gate'&&gateIntegrity(result.state)===0)standing.status='fulfilled';
    if(standing.verb==='stage-gate'&&standing.unitIds.every(id=>company(result.state,id)?.cohesion<=0||company(result.state,id)?.locationId===gateRules.approachId))standing.status='fulfilled';
    if(standing.verb==='black-knight-vault'&&standing.unitIds.every(id=>company(result.state,id)?.cohesion<=0||company(result.state,id)?.locationId===standing.targetId))standing.status='fulfilled';
    if(standing.verb==='wraith-leap'&&standing.unitIds.every(id=>company(result.state,id)?.cohesion<=0||company(result.state,id)?.locationId===standing.targetId))standing.status='fulfilled';
    if(standing.verb==='shroud-arrow'&&company(result.state,standing.targetId)?.cohesion<=0)standing.status='fulfilled';
    if(airVerbs.has(standing.verb)&&standing.unitIds.every(id=>{const u=company(result.state,id);return u.cohesion<=0||flightComplete(standing,u)||(standing.verb==='capture-ground'&&result.state.positions.find(p=>p.id===u.locationId)?.controller==='host');}))standing.status='fulfilled';
    if(['reinforce','withdraw'].includes(standing.verb)&&standing.unitIds.every(id=>company(result.state,id)?.cohesion<=0||company(result.state,id)?.locationId===(isFormation(standing)?standing.formationTargets[id]:standing.targetId)))standing.status='fulfilled';
    if(['deploy-sector','return-nexus'].includes(standing.verb)&&standing.unitIds.every(id=>company(result.state,id)?.cohesion<=0||stagingComplete(result.state,standing,company(result.state,id))))standing.status='fulfilled';
    if(standing.verb==='rotate'&&standing.pairs.every(([a,b])=>company(result.state,a)?.locationId===standing.anchors[b]&&company(result.state,b)?.locationId===standing.anchors[a]))standing.status='fulfilled';
  }
  // Only emit obstruction transitions; a continuing blockage stays in state but
  // does not flood the event stream. Clearing or changing it emits one event.
  const previous=state.commandBlockages??{};
  const current={};
  for(const item of plan.blocked){
    const key=item.withUnitId?[item.unitId,item.withUnitId].sort().join('|'):item.unitId;
    current[key]={...item};
    if(previous[key]?.reason!==item.reason||previous[key]?.orderId!==item.orderId){
      result.state.events.push({phase:result.state.phase,kind:'standing-order-blocked',...item});
    }
  }
  for(const [key,item] of Object.entries(previous)){
    if(!(key in current))result.state.events.push({phase:result.state.phase,kind:'standing-order-unblocked',...item});
  }
  result.state.commandBlockages=current;
  return {...result,commandPlan:plan};
}

import {lightView} from "../lib/light.js";
import {dawnstoneView} from '../lib/dawnstone.js';
import {blessingSectors,isBlessingSource} from '../lib/thurible.js';
import {gateView} from '../lib/gate.js';
import {canHeroIntervene,canHeroSuspend,isHeroSuspended,heroCPMultiplier} from '../lib/hero-intervention.js';
import {activeBoltAnchors,isBallista} from '../lib/ballista.js';
import {activeMarks} from '../lib/shroud.js';
import {isFlier,isAirborne,airAnchor} from '../lib/flight.js';
import { readFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { createInitialState, defaultRules, canonicalConfig } from '../engine/siege-engine.js';
import { projectBlockages } from './ui-event-adapter.js';
import {availableOrders,isSingleEntity} from '../lib/unit-capabilities.js';
import { positionState } from '../lib/position-state.js';
import { getEastWestSectorCondition } from '../lib/sector-condition.js';
const read = path => JSON.parse(readFileSync(new URL('../../data/'+path+'.json', import.meta.url),'utf8'));
export function loadScenario() {
  const load = name => read('scenarios/hold-until-dawn/'+name);
  const fortress=load('fortress'), deployment=load('deployment'), host=load('host-topology'), macro=load('macro-topology');
  const coalitionTypes=read('units/coalition'),hostTypes=read('units/host');
  const unitTypes=[...coalitionTypes.unitTypes,...hostTypes.unitTypes];
  const config=canonicalConfig({fortress,deployment,hostTopology:host,macroTopology:macro,
    routes:load('routes'),fireCoverage:load('fire-coverage'),coalitionTypes,hostTypes,
    rangedRules:read('rules/ranged-fire')});
  return {state:createInitialState(config),topology:{fortress,host,macro},unitTypes,config,lastPhase:null,briefingSessionId:randomUUID()};
}
export function projectState(state, unitTypes, controlRules=defaultRules.control,lastPhase=null,eventFeed=lastPhase?.feed??[]) {
  const positions=[...state.positions,...state.hostNodes.filter(n=>!state.positions.some(p=>p.id===n.id)).map(n=>({...n,zone:n.kind,label:n.id==='GHOP_2_APP'?'Gate approach · demolition slot':n.id}))];
  const marks=activeMarks(state),bolts=activeBoltAnchors(state);
  return {phase:state.phase,light:lightView(state),dawnstone:dawnstoneView(state),thuribleBlessings:blessingSectors(state),gate:gateView(state),shroudMarks:structuredClone(marks),boltAnchors:structuredClone(bolts),breakThreshold:controlRules.cohesionBreakThresholdPercent,
    units:state.units.map(u=>{const t=unitTypes.find(t=>t.id===u.typeId);return {...structuredClone(u),availableOrders:availableOrders(u,state),canHeroIntervene:canHeroIntervene(u),blessingSource:isBlessingSource(u),canHeroSuspend:canHeroSuspend(u),heroCPMultiplier:heroCPMultiplier(u),heroSuspended:isHeroSuspended(u),projectedHeroCohesion:u.pendingHeroCohesion??u.cohesion,singleEntity:u.faction==='host'&&isSingleEntity(u,{unitTypes}),...(isFlier(u)?{flightState:isAirborne(u)?'flying':'grounded',airAnchorId:airAnchor(u)}:{}),baseCP:t?.baseCP??null,baseAR:t?.baseAR??null,nominalSize:t?.companySize??t?.teamSize??t?.batterySize??null,...(isBallista(u)?{conditionMode:'gm-only'}:{})};}),
    positions:positions.map(p=>{const {owner,contested,controlChallenge,effectiveDenial,occupants}=positionState(state,p.id,controlRules);return {...structuredClone(p),owner,contested,controlChallenge,effectiveDenial,occupantUnitIds:occupants.map(u=>u.id),boltAnchorBatteryIds:bolts.filter(b=>b.positionId===p.id).flatMap(b=>b.batteryIds),shroudMarkedUnitIds:marks.filter(m=>m.positionId===p.id).map(m=>m.targetUnitId),airborneUnitIds:state.units.filter(u=>u.cohesion>0&&airAnchor(u)===p.id).map(u=>u.id)};}),
    sectors:[...state.sectors,{id:'deep-barracks',label:'Deep Barracks'}].map(s=>{const ps=state.positions.filter(p=>p.sectorId===s.id&&p.countsForSectorCondition);return {...structuredClone(s),held:ps.filter(p=>p.controller==='coalition').length,total:ps.length,condition:s.conditionMapping==='eastWest'?getEastWestSectorCondition(ps,controlRules.eastWestSectorConditionByHeld).condition:null};}),
    pendingOrders:structuredClone(state.pendingOrders??[]),commandBlockages:structuredClone(state.commandBlockages??{}),lastPhase:structuredClone(lastPhase),eventFeed:structuredClone(eventFeed),blockageDetails:projectBlockages(state),standingOrders:structuredClone(state.standingOrders??[]),events:structuredClone(state.events??[])};
}

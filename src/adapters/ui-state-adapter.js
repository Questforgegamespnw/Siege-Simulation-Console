import { readFileSync } from 'node:fs';
import { createInitialState, defaultRules } from '../engine/siege-engine.js';
import { positionState } from '../lib/position-state.js';
import { getEastWestSectorCondition } from '../lib/sector-condition.js';
const read = path => JSON.parse(readFileSync(new URL('../../data/'+path+'.json', import.meta.url),'utf8'));
export function loadScenario() {
  const load = name => read('scenarios/hold-until-dawn/'+name);
  const fortress=load('fortress'), deployment=load('deployment'), host=load('host-topology'), macro=load('macro-topology');
  const unitTypes=[...read('units/coalition').unitTypes,...read('units/host').unitTypes];
  return {state:createInitialState({fortress,deployment,hostTopology:host}),topology:{fortress,host,macro},unitTypes};
}
export function projectState(state, unitTypes, controlRules=defaultRules.control) {
  const positions=[...state.positions,...state.hostNodes.filter(n=>!state.positions.some(p=>p.id===n.id)).map(n=>({...n,zone:n.kind,label:n.id}))];
  return {phase:state.phase,breakThreshold:controlRules.cohesionBreakThresholdPercent,
    units:state.units.map(u=>{const t=unitTypes.find(t=>t.id===u.typeId);return {...structuredClone(u),baseCP:t?.baseCP??null,baseAR:t?.baseAR??null,nominalSize:t?.companySize??t?.teamSize??null};}),
    positions:positions.map(p=>{const {owner,contested,controlChallenge,effectiveDenial,occupants}=positionState(state,p.id,controlRules);return {...structuredClone(p),owner,contested,controlChallenge,effectiveDenial,occupantUnitIds:occupants.map(u=>u.id)};}),
    sectors:[...state.sectors,{id:'deep-barracks',label:'Deep Barracks'}].map(s=>{const ps=state.positions.filter(p=>p.sectorId===s.id&&p.countsForSectorCondition);return {...structuredClone(s),held:ps.filter(p=>p.controller==='coalition').length,total:ps.length,condition:s.conditionMapping==='eastWest'?getEastWestSectorCondition(ps,controlRules.eastWestSectorConditionByHeld).condition:null};}),
    standingOrders:structuredClone(state.standingOrders??[]),events:structuredClone(state.events??[])};
}

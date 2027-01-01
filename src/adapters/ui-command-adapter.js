import {adjudicateLight} from "../lib/light.js";
import {adjudicateDawnstone} from '../lib/dawnstone.js';
import {registerHeroIntervention} from '../lib/hero-intervention.js';
import {isBallista} from '../lib/ballista.js';
import { randomUUID } from 'node:crypto';
import { issueStandingOrder, cancelStandingOrder } from '../engine/persistent-orders.js';

// A UI command registers intent only. The existing engine owns precedence.
export function applyCommand(state, command) {
  if (!command || typeof command !== 'object' || Array.isArray(command)) throw Error('Command object required');
  if (command.action === 'cancel') {
    if (typeof command.id !== 'string' || !state.standingOrders?.some(o => o.id === command.id)) throw Error('Unknown assignment');
    return cancelStandingOrder(state, command.id);
  }
  if(command.action==='light-control')return adjudicateLight(state,command);
  if(command.action==='dawnstone-control')return adjudicateDawnstone(state,command);
  if(command.action==='hero-intervention')return registerHeroIntervention(state,command);
  if(command.action==='equipment-condition'){
    const {unitIds,condition,expectedPhase}=command;
    if(expectedPhase!==state.phase)throw Error('Phase changed; refresh before adjusting condition');
    if(!Array.isArray(unitIds)||!unitIds.length||new Set(unitIds).size!==unitIds.length||!unitIds.every(id=>isBallista(state.units.find(u=>u.id===id))))throw Error('Select only Ballista batteries');
    if(typeof condition!=='number'||!Number.isFinite(condition)||condition<0||condition>100)throw Error('Condition must be between 0 and 100');
    const next=structuredClone(state);
    for(const u of next.units.filter(u=>unitIds.includes(u.id))){
      next.events.push({phase:next.phase,kind:'equipment-condition-adjusted',unitId:u.id,before:u.cohesion,after:condition});
      u.cohesion=condition;
    }
    return next;
  }
  if (command.action !== 'issue') throw Error('Unknown command action');
  const { faction, unitIds, verb } = command;
  if (!Array.isArray(unitIds) || !unitIds.length || unitIds.some(id => typeof id !== 'string')) throw Error('Select one or more companies');
  if (unitIds.some(id => !state.units.some(u => u.id === id && u.cohesion > 0))) throw Error('Unknown or depleted company');
  let targetId, pairs;
  if (verb === 'assault-east-wall') {
    if (command.targetId !== undefined && command.targetId !== 'east-wall') throw Error('Legacy East Wall order requires East Wall target');
    targetId = 'east-wall';
  } else if (['assault-sector','deploy-sector','fly-to','shroud-arrow','wraith-leap','ballista-barrage','black-knight-vault','stage-gate','batter-gate','profane-ward','corrupt-dawnstone','damage-dawnstone'].includes(verb)) {
    targetId = command.targetId;
  } else if (verb === 'reinforce' || verb === 'withdraw') {
    if (typeof command.targetId !== 'string') throw Error('Target position required');
    targetId = command.targetId;
  } else if (verb === 'rotate') {
    // Initial UI supports one explicit pair; engine supports larger pair sets.
    if (unitIds.length !== 2) throw Error('Select exactly two companies to rotate');
    pairs = [[...unitIds]];
  } else if (!['hold-position','return-nexus','take-flight','land','capture-ground'].includes(verb)) throw Error('Unsupported order');
  return issueStandingOrder(state,{id:randomUUID(), faction, unitIds, verb, targetId, pairs,deploymentMode:command.deploymentMode});
}

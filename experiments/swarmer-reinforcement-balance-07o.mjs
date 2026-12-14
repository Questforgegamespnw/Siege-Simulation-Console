import {readFileSync} from 'node:fs';
import {createInitialState} from '../src/engine/state.js';
import {resolveBattlefieldCombat} from '../src/engine/battlefield-combat.js';
const j=p=>JSON.parse(readFileSync(new URL(p,import.meta.url)));
const base={fortress:j('../data/scenarios/hold-until-dawn/fortress.json'),routes:j('../data/scenarios/hold-until-dawn/routes.json'),hostTopology:j('../data/scenarios/hold-until-dawn/host-topology.json'),deployment:j('../data/scenarios/hold-until-dawn/deployment.json'),fireCoverage:j('../data/scenarios/hold-until-dawn/fire-coverage.json'),coalitionTypes:j('../data/units/coalition.json'),hostTypes:j('../data/units/host.json'),combatRules:j('../data/rules/combat.json'),rangedRules:j('../data/rules/ranged-fire.json'),innerSupportClearLanes:{'east-wall':true},engagementReach:'frontage'};
function run(cp,replenish){const cfg=structuredClone(base);cfg.swarmerReinforcement=replenish;cfg.hostTypes.unitTypes.find(t=>t.id==='swarmer').baseCP=cp;
 let s=createInitialState(cfg);const sw=s.units.filter(u=>u.typeId==='swarmer'),def=s.units.find(u=>u.typeId==='men-at-arms'),arch=s.units.find(u=>u.typeId==='archer');
 sw.forEach(u=>u.locationId='WWOP_1_APP');sw.slice(0,3).forEach(u=>u.locationId='EWOP_1');sw.slice(3,6).forEach(u=>u.locationId='EWOP_1_CLM');sw.slice(6,9).forEach(u=>u.locationId='EWOP_1_APP');sw.slice(9,12).forEach(u=>u.locationId='HN');def.locationId='EWOP_1';arch.locationId='EWIP_2';
 const initial=sw.slice(0,12).reduce((sum,u)=>sum+u.cohesion,0);const phases=[];
 for(let i=1;i<=12;i++){const r=resolveBattlefieldCombat(s,cfg);s=r.state;const front=sw.slice(0,3).map(u=>s.units.find(x=>x.id===u.id));const pool=sw.slice(3,12).map(u=>s.units.find(x=>x.id===u.id));phases.push({phase:i,hostCP:r.melee[0]?.hostCP??0,coalitionCP:r.melee[0]?.coalitionCP??0,frontAverage:front.reduce((n,u)=>n+u.cohesion,0)/3,reserveTotal:pool.reduce((n,u)=>n+u.cohesion,0),coalition:s.units.find(u=>u.id===def.id).cohesion,replacementEvents:r.replacements.length});}
 return {cp,replenish,first:phases[0],sixth:phases[5],last:phases.at(-1),phases,remainingSwarmerStrength:sw.slice(0,12).reduce((n,u)=>n+s.units.find(x=>x.id===u.id).cohesion,0),initial};}
const results=[45,60,80,100].flatMap(cp=>[false,true].map(replenish=>run(cp,replenish)));
console.log('STATIC CONTACT DIAGNOSTIC — 12 phases; no movement, capture, rotations, or changing contact eligibility.');
console.table(results.map(r=>({cp:r.cp,replenish:r.replenish,phase1HostCP:r.first.hostCP,phase6HostCP:r.sixth.hostCP,phase12HostCP:r.last.hostCP,phase12FrontAvg:r.last.frontAverage,phase12ReserveTotal:r.last.reserveTotal,phase12Coalition:r.last.coalition,remainingSwarmers:r.remainingSwarmerStrength})));

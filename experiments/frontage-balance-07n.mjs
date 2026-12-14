import {readFileSync} from 'node:fs';
import {createInitialState} from '../src/engine/state.js';
import {resolveBattlefieldCombat} from '../src/engine/battlefield-combat.js';
import {resolveMovementPhase} from '../src/engine/movement-resolver.js';
const j=p=>JSON.parse(readFileSync(new URL(p,import.meta.url)));
const base={fortress:j('../data/scenarios/hold-until-dawn/fortress.json'),routes:j('../data/scenarios/hold-until-dawn/routes.json'),hostTopology:j('../data/scenarios/hold-until-dawn/host-topology.json'),deployment:j('../data/scenarios/hold-until-dawn/deployment.json'),fireCoverage:j('../data/scenarios/hold-until-dawn/fire-coverage.json'),coalitionTypes:j('../data/units/coalition.json'),hostTypes:j('../data/units/host.json'),combatRules:j('../data/rules/combat.json'),rangedRules:j('../data/rules/ranged-fire.json'),innerSupportClearLanes:{'east-wall':true},engagementReach:'frontage'};
const pick=(s,f,t,n)=>s.units.filter(u=>u.faction===f&&u.typeId===t).slice(0,n);
function run(cp,rotate){
 const cfg=structuredClone(base);cfg.hostTypes.unitTypes.find(t=>t.id==='swarmer').baseCP=cp;
 let s=createInitialState(cfg);const [front,reserve]=pick(s,'coalition','men-at-arms',2),[arch]=pick(s,'coalition','archer',1),sw=pick(s,'host','swarmer',6);
 front.locationId='EWOP_1';reserve.locationId='EWIP_1';arch.locationId='EWIP_2';
 for(const [i,u] of sw.entries())u.locationId=i<3?'EWOP_1':'EWOP_2_APP';
 const timeline=[];
 for(let phase=1;phase<=8;phase++){
   const current=s.units.find(u=>u.locationId==='EWOP_1'&&u.faction==='coalition'&&u.typeId==='men-at-arms');
   const back=s.units.find(u=>u.locationId==='EWIP_1'&&u.faction==='coalition'&&u.typeId==='men-at-arms');
   const swap=rotate&&phase===4&&current?.cohesion>0&&back?.cohesion>0;
   s=resolveMovementPhase(s,swap?[{kind:'local-swap',unitId:current.id,withUnitId:back.id}]:[],cfg);
   const r=resolveBattlefieldCombat(s,cfg);s=r.state;
   timeline.push({phase,swap,coalitionCP:+(r.melee[0]?.coalitionCP??0).toFixed(1),hostCP:+(r.melee[0]?.hostCP??0).toFixed(1),frontCohesion:s.units.find(u=>u.locationId==='EWOP_1'&&u.faction==='coalition'&&u.typeId==='men-at-arms')?.cohesion??0,reserveCohesion:s.units.find(u=>u.locationId==='EWIP_1'&&u.faction==='coalition'&&u.typeId==='men-at-arms')?.cohesion??0,hostAvgCohesion:+(sw.reduce((n,u)=>n+s.units.find(x=>x.id===u.id).cohesion,0)/sw.length).toFixed(1)});
 }
 return {cp,rotate,timeline};
}
const results=[45,70,100].flatMap(cp=>[false,true].map(rot=>run(cp,rot)));
for(const r of results){console.log(`\nSwarmer CP ${r.cp}, swap ${r.rotate}`);console.table(r.timeline)}

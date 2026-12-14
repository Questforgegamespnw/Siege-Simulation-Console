import {readFileSync,writeFileSync} from 'node:fs';
import {createInitialState} from '../src/engine/state.js';
import {resolveSiegePhase} from '../src/engine/phase-resolver.js';
import {dispatchEastWallHostOrders} from '../src/engine/host-route-dispatch.js';
const read=p=>JSON.parse(readFileSync(new URL(p,import.meta.url)));
const config={routes:read('../data/scenarios/hold-until-dawn/routes.json'),fortress:read('../data/scenarios/hold-until-dawn/fortress.json'),hostTopology:read('../data/scenarios/hold-until-dawn/host-topology.json'),deployment:read('../data/scenarios/hold-until-dawn/deployment.json'),fireCoverage:read('../data/scenarios/hold-until-dawn/fire-coverage.json'),coalitionTypes:read('../data/units/coalition.json'),hostTypes:read('../data/units/host.json'),combatRules:read('../data/rules/combat.json'),rangedRules:read('../data/rules/ranged-fire.json'),innerSupportClearLanes:{'east-wall':true}};
config.hostTypes.unitTypes.find(t=>t.id==='swarmer').baseCP=100;
export function run(thirdGuard){
 let state=createInitialState(config);
 const pick=(type,faction,n)=>state.units.filter(u=>u.typeId===type&&u.faction===faction).slice(0,n);
 const maa=pick('men-at-arms','coalition',1)[0],spear=pick('spearman','coalition',1)[0],arch=pick('archer','coalition',3);
 maa.locationId='EWOP_1';spear.locationId='EWOP_2';arch[0].locationId=thirdGuard?'EWOP_3':'EWIP_3';arch[1].locationId='EWIP_1';arch[2].locationId='EWIP_2';
 const swarmers=pick('swarmer','host',11);
 const rows=[];
 for(let p=1;p<=12;p++){
  const orders=dispatchEastWallHostOrders(state,{fortress:config.fortress});
  const result=resolveSiegePhase(state,orders,config);state=result.state;
  const combat=result.melee.find(e=>e.clusterId==='east-wall-sector-combat');
  const at=id=>swarmers.filter(u=>state.units.find(x=>x.id===u.id)?.locationId===id).length;
  rows.push({phase:p,orders:orders.map(o=>({kind:o.kind,unitId:o.unitId,to:o.to})),atApproach:[1,2,3].reduce((a,n)=>a+at(`EWOP_${n}_APP`),0),atClimb:[1,2,3].reduce((a,n)=>a+at(`EWOP_${n}_CLM`),0),atWall:[1,2,3].reduce((a,n)=>a+at(`EWOP_${n}`),0),atPassage:[1,2,3].reduce((a,n)=>a+at(`EW_PASS_${n}`),0),atInner:[1,2,3].reduce((a,n)=>a+at(`EWIP_${n}`),0),atNexus:at('HN'),eastThirdController:state.positions.find(x=>x.id==='EWOP_3').controller,hostCP:combat?.hostCP??0,coalitionCP:combat?.coalitionCP??0,ratio:combat?.ratio??null,broken:[maa,spear,...arch].filter(u=>state.units.find(x=>x.id===u.id).cohesion<=25).map(u=>u.id),events:state.events.filter(e=>e.phase===p&&['position-claimed','capture-committed','assault-contact','interior-assault-contact'].includes(e.kind))});
 }
 return {label:thirdGuard?'defended':'open',rows};
}
const results=[run(true),run(false)];
for(const result of results){console.log('\n'+result.label);console.table(result.rows.map(r=>({phase:r.phase,nexus:r.atNexus,approach:r.atApproach,climb:r.atClimb,wall:r.atWall,passage:r.atPassage,inner:r.atInner,third:r.eastThirdController,hostCP:r.hostCP.toFixed(1),ratio:r.ratio?.toFixed(2)??'-',broken:r.broken.length,captures:r.events.filter(e=>e.kind==='position-claimed').length})));}
writeFileSync(new URL('./local-route-results-07k.json',import.meta.url),JSON.stringify(results,null,2));

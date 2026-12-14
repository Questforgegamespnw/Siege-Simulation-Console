import {readFileSync,writeFileSync} from 'node:fs';
import {createInitialState} from '../src/engine/state.js';
import {resolveBattlefieldCombat} from '../src/engine/battlefield-combat.js';
import {resolveSiegePhase} from '../src/engine/phase-resolver.js';
const read=p=>JSON.parse(readFileSync(new URL(p,import.meta.url)));
const base={routes:read('../data/scenarios/hold-until-dawn/routes.json'),fortress:read('../data/scenarios/hold-until-dawn/fortress.json'),hostTopology:read('../data/scenarios/hold-until-dawn/host-topology.json'),deployment:read('../data/scenarios/hold-until-dawn/deployment.json'),fireCoverage:read('../data/scenarios/hold-until-dawn/fire-coverage.json'),coalitionTypes:read('../data/units/coalition.json'),hostTypes:read('../data/units/host.json'),combatRules:read('../data/rules/combat.json'),rangedRules:read('../data/rules/ranged-fire.json'),innerSupportClearLanes:{'east-wall':true}};
const schedules={bottleneck:[0,0,3,6,6,9,9,9,9],foothold:[0,0,3,7,7,11,11,11,11]};
const harpySchedule=[0,0,0,2,4,6,6,6,6];
function run({label,schedule,thirdGuard,capturePhase=null}){
 const config=structuredClone(base);config.hostTypes.unitTypes.find(t=>t.id==='swarmer').baseCP=100;
 let state=createInitialState(config);
 const pick=(type,faction,n)=>state.units.filter(u=>u.typeId===type&&u.faction===faction).slice(0,n);
 const maa=pick('men-at-arms','coalition',1)[0],spear=pick('spearman','coalition',1)[0],arch=pick('archer','coalition',3),sw=pick('swarmer','host',11),harpies=pick('harpy','host',6);
 maa.locationId='EWOP_1';spear.locationId='EWOP_2';arch[0].locationId=thirdGuard?'EWOP_3':'EWIP_3';arch[1].locationId='EWIP_1';arch[2].locationId='EWIP_2';
 const rows=[];
 for(let p=1;p<=9;p++){
  state.phase=p;const count=schedules[schedule][p-1],hCount=harpySchedule[p-1];
  for(let i=0;i<sw.length;i++){
   const u=state.units.find(x=>x.id===sw[i].id);
   if(i<count)u.locationId=`EWOP_${i%3+1}`;
   else if(i<Math.min(sw.length,count+3))u.locationId=`EWOP_${i%3+1}_APP`;
   else u.locationId='HN';
  }
  for(let i=0;i<harpies.length;i++)state.units.find(x=>x.id===harpies[i].id).locationId=i<hCount?`EWIP_${i%2+1}`:'HN';
  let res;
  if(capturePhase===p){
    // Explicit capture commitment at EWOP_3; the scenario still scripts arrivals.
    const claimant=state.units.find(u=>u.id===sw[2].id);
    res=resolveSiegePhase({...state,phase:p-1},[{kind:'host-capture',unitId:claimant.id,to:'EWOP_3'}],config);
  } else res=resolveBattlefieldCombat(state,config);
  state=res.state;
  const m=res.melee.find(x=>x.clusterId==='east-wall-sector-combat');const r=res.exterior.find(x=>x.sectorId==='east-wall');
  const current=id=>state.units.find(u=>u.id===id).cohesion;
  const avg=arr=>arr.reduce((a,u)=>a+current(u.id),0)/arr.length;
  rows.push({phase:p,swarmers:count,harpies:hCount,exteriorArcherCount:res.discovered.exterior.find(x=>x.sectorId==='east-wall')?.archers.length??0,exteriorHostLoss:r?.baseTargetLoss??null,hostCP:m?.hostCP??0,coalitionCP:m?.coalitionCP??0,ratio:m?.ratio??null,coalitionBaseLoss:m?.baseCoalitionLoss??0,hostBaseLoss:m?.baseHostLoss??0,maaCohesion:current(maa.id),spearmanCohesion:current(spear.id),archerCohesion:arch.map(a=>current(a.id)),meanSwarmerCohesion:avg(sw),meanHarpyCohesion:avg(harpies),effectiveDefenders:[maa,spear,...arch].filter(u=>current(u.id)>25).length,broken:[maa,spear,...arch].filter(u=>current(u.id)<=25).map(u=>u.id),eastThirdController:state.positions.find(x=>x.id==='EWOP_3').controller,captureEvents:state.events.filter(e=>e.phase===p&&e.kind==='position-claimed').length});
 }
 return {label,schedule,thirdGuard,rows};
}
const results=[run({label:'A. Defended third position / 3-6-9',schedule:'bottleneck',thirdGuard:true}),run({label:'B. Open third position / 3-7-11',schedule:'foothold',thirdGuard:false}),run({label:'C. Open third position / 3-6-9 (access-only control)',schedule:'bottleneck',thirdGuard:false}),run({label:'D. Open third position / 3-7-11 with phase-3 Capture commitment',schedule:'foothold',thirdGuard:false,capturePhase:3})];
for(const result of results){console.log('\n'+result.label);console.table(result.rows.map(r=>({P:r.phase,sw:r.swarmers,harpies:r.harpies,exteriorArchers:r.exteriorArcherCount,hostCP:r.hostCP.toFixed(1),coalCP:r.coalitionCP.toFixed(1),ratio:r.ratio===null?'-':r.ratio.toFixed(2),coalLoss:r.coalitionBaseLoss,MAA:r.maaCohesion.toFixed(1),Spear:r.spearmanCohesion.toFixed(1),Archers:r.archerCohesion.map(x=>x.toFixed(0)).join('/'),broken:r.broken.length})));}
writeFileSync(new URL('./capture-results.json',import.meta.url),JSON.stringify(results,null,2));

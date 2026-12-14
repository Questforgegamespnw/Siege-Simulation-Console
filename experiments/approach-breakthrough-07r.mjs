import {readFileSync,writeFileSync} from 'node:fs';
import {createInitialState} from '../src/engine/state.js';
import {resolveSiegePhase} from '../src/engine/phase-resolver.js';
import {resolveMovementPhase} from '../src/engine/movement-resolver.js';
import {dispatchEastWallHostOrders} from '../src/engine/host-route-dispatch.js';
const j=p=>JSON.parse(readFileSync(new URL(p,import.meta.url)));
const base={fortress:j('../data/scenarios/hold-until-dawn/fortress.json'),routes:j('../data/scenarios/hold-until-dawn/routes.json'),hostTopology:j('../data/scenarios/hold-until-dawn/host-topology.json'),deployment:j('../data/scenarios/hold-until-dawn/deployment.json'),fireCoverage:j('../data/scenarios/hold-until-dawn/fire-coverage.json'),coalitionTypes:j('../data/units/coalition.json'),hostTypes:j('../data/units/host.json'),combatRules:j('../data/rules/combat.json'),rangedRules:j('../data/rules/ranged-fire.json'),innerSupportClearLanes:{'east-wall':true},engagementReach:'frontage'};
function run(cp,replenish,rotate,openFlank){
 const cfg=structuredClone(base);cfg.swarmerReinforcement=replenish;cfg.hostTypes.unitTypes.find(t=>t.id==='swarmer').baseCP=cp;
 let state=createInitialState(cfg);const select=(type,n)=>state.units.filter(u=>u.faction==='coalition'&&u.typeId===type).slice(0,n);
 const [maa,backup]=select('men-at-arms',2),[spear]=select('spearman',1),arch=select('archer',3);
 maa.locationId='EWOP_1';backup.locationId='EWIP_1';spear.locationId='EWOP_2';arch[0].locationId=openFlank?'EWIP_3':'EWOP_3';arch[1].locationId='EWIP_2';arch[2].locationId='EWIP_3';
 const initial=state.units.filter(u=>u.typeId==='swarmer').reduce((n,u)=>n+u.cohesion,0);
 const rows=[];let failure=null;
 for(let phase=1;phase<=16;phase++){
  const orders=dispatchEastWallHostOrders(state,{fortress:cfg.fortress,maxSwarmers:18});
  if(rotate&&phase===5){const a=state.units.find(u=>u.id===maa.id),b=state.units.find(u=>u.id===backup.id);if(a.locationId==='EWOP_1'&&b.locationId==='EWIP_1'&&a.cohesion>25&&b.cohesion>25)orders.unshift({kind:'local-swap',unitId:a.id,withUnitId:b.id});}
  const accepted=[];const rejected=[];for(const order of orders){try{resolveMovementPhase(state,[...accepted,order],cfg);accepted.push(order);}catch(e){rejected.push({order,reason:e.message});}}
  let r;try{r=resolveSiegePhase(state,accepted,cfg);}catch(e){failure={phase,message:e.message,orders};break;}
  const prev=state;state=r.state;
  const sw=state.units.filter(u=>u.typeId==='swarmer');const loc=id=>sw.filter(u=>u.locationId===id&&u.cohesion>0).length;
  const ev=state.events.filter(e=>e.phase===state.phase);
  const total=sw.reduce((n,u)=>n+u.cohesion,0);
  rows.push({phase:state.phase,hostAtApproach:[1,2,3].reduce((n,i)=>n+loc(`EWOP_${i}_APP`),0),hostClimbing:[1,2,3].reduce((n,i)=>n+loc(`EWOP_${i}_CLM`),0),hostOuter:[1,2,3].reduce((n,i)=>n+loc(`EWOP_${i}`),0),hostInner:[1,2,3].reduce((n,i)=>n+loc(`EWIP_${i}`),0),hostMuster:loc('EWMP'),hostTotalCohesion:total,hostLoss:initial-total,coalitionFrontline:state.units.filter(u=>u.faction==='coalition'&&u.locationId.startsWith('EWOP_')).map(u=>({id:u.id,cohesion:u.cohesion})),captures:ev.filter(e=>e.kind==='position-claimed').map(e=>e.positionId),replacements:ev.filter(e=>e.kind==='swarmer-replacement').reduce((n,e)=>n+e.amount,0),swaps:ev.filter(e=>e.kind==='local-swap').length,hostCP:r.melee.find(e=>e.sectorId==='east-wall')?.hostCP??0,coalitionCP:r.melee.find(e=>e.sectorId==='east-wall')?.coalitionCP??0,orderCount:accepted.length,rejected,orders:accepted.map(o=>({kind:o.kind,unitId:o.unitId,to:o.to}))});
 }
 return {cp,replenish,rotate,openFlank,rows,failure,firstOuterCapture:rows.find(r=>r.captures.some(x=>x.startsWith('EWOP_')))?.phase??null,firstInner:rows.find(r=>r.hostInner>0)?.phase??null,firstInnerCapture:rows.find(r=>r.captures.some(x=>x.startsWith('EWIP_')))?.phase??null};
}
const results=[45,60,80,100].flatMap(cp=>[false,true].flatMap(replenish=>[false,true].flatMap(rotate=>[false,true].map(openFlank=>run(cp,replenish,rotate,openFlank)))));
console.table(results.map(r=>({cp:r.cp,reinf:r.replenish,swap:r.rotate,open:r.openFlank,phases:r.rows.length,fail:r.failure?.message??'',firstCapture:r.firstOuterCapture,firstInner:r.firstInner,firstInnerCapture:r.firstInnerCapture,hostLoss:r.rows.at(-1)?.hostLoss?.toFixed(1),hostOuter:r.rows.at(-1)?.hostOuter,hostInner:r.rows.at(-1)?.hostInner})));
writeFileSync(new URL('./approach-breakthrough-results-07r.json',import.meta.url),JSON.stringify(results,null,2));

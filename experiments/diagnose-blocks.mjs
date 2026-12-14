import {readFileSync,writeFileSync} from 'node:fs';
import {createInitialState} from '../src/engine/state.js';
import {issueStandingOrder,resolveOrderedSiegePhase,planPersistentOrders} from '../src/engine/persistent-orders.js';
import {routeCandidates} from '../src/engine/standing-route-planner.js';
import {resolveMovementPhase} from '../src/engine/movement-resolver.js';
const j=p=>JSON.parse(readFileSync(new URL(p,import.meta.url)));
const config={fortress:j('../data/scenarios/hold-until-dawn/fortress.json'),routes:j('../data/scenarios/hold-until-dawn/routes.json'),hostTopology:j('../data/scenarios/hold-until-dawn/host-topology.json'),deployment:j('../data/scenarios/hold-until-dawn/deployment.json'),fireCoverage:j('../data/scenarios/hold-until-dawn/fire-coverage.json'),coalitionTypes:j('../data/units/coalition.json'),hostTypes:j('../data/units/host.json'),combatRules:j('../data/rules/combat.json'),rangedRules:j('../data/rules/ranged-fire.json'),innerSupportClearLanes:{'east-wall':true},engagementReach:'frontage',swarmerReinforcement:true};
let s=createInitialState(config);
const find=(type,n)=>s.units.filter(u=>u.faction==='coalition'&&u.typeId===type).slice(0,n);
const [front,reserve,remote]=find('men-at-arms',3),[spear]=find('spearman',1),arch=find('archer',3);
front.locationId='EWOP_1';reserve.locationId='EWIP_1';remote.locationId='DB';spear.locationId='EWOP_2';arch[0].locationId='EWOP_3';arch[1].locationId='EWIP_2';arch[2].locationId='EWIP_3';
const host=s.units.filter(u=>u.faction==='host'&&u.typeId==='swarmer').slice(0,18);
s=issueStandingOrder(s,{id:'host-east-assault',faction:'host',unitIds:host.map(u=>u.id),verb:'assault-east-wall'});
s=issueStandingOrder(s,{id:'coalition-front-hold',faction:'coalition',unitIds:[front.id,spear.id,arch[0].id],verb:'hold-position'});
s=issueStandingOrder(s,{id:'coalition-reinforce',faction:'coalition',unitIds:[remote.id],verb:'reinforce',targetId:'EWIP_2'});
const rows=[];let error=null;
for(let step=1;step<=16;step++){
  if(step===4)s=issueStandingOrder(s,{id:'coalition-rotate',faction:'coalition',unitIds:[front.id,reserve.id],verb:'rotate',pairs:[[front.id,reserve.id]]});
  if(step===8)s=issueStandingOrder(s,{id:'coalition-withdraw',faction:'coalition',unitIds:[spear.id],verb:'withdraw',targetId:'EWIP_1'});
  try{
    if(step===3||step===8||step===12){for(const id of [remote.id,spear.id]){const u=s.units.find(x=>x.id===id);const target=id===remote.id?'EWIP_2':'EWIP_1';const cs=routeCandidates(s,u,target,config); console.log('DIAG',step,id,u.locationId,target,'candidates',cs);for(const c of cs){try{resolveMovementPhase(s,[c],config);console.log('  OK',c.kind,c.to)}catch(e){console.log('  REJECT',c.kind,c.to,e.message)}}console.log('TARGET',s.positions.find(p=>p.id===target), 'OCCUPANTS',s.units.filter(x=>x.locationId===target).map(x=>[x.id,x.typeId,x.faction,x.cohesion]));}}
    const out=resolveOrderedSiegePhase(s,config);s=out.state;
    const ev=s.events.filter(e=>e.phase===s.phase);
    rows.push({phase:s.phase,planned:out.commandPlan.orders.map(o=>({kind:o.kind,unitId:o.unitId,to:o.to??null})),blocked:out.commandPlan.blocked,events:ev.filter(e=>['zone-departure','zone-arrival','local-swap','position-claimed','standing-order-blocked','swarmer-replacement'].includes(e.kind)),orders:s.standingOrders.map(o=>({id:o.id,status:o.status,unitIds:o.unitIds})),coalition:[front,reserve,remote,spear].map(u=>{const x=s.units.find(z=>z.id===u.id);return {id:x.id,location:x.locationId,cohesion:x.cohesion};}),hostOuter:s.units.filter(u=>u.faction==='host'&&u.typeId==='swarmer'&&u.locationId.startsWith('EWOP_')&&!u.locationId.includes('_APP')&&!u.locationId.includes('_CLM')).length,hostInner:s.units.filter(u=>u.faction==='host'&&u.typeId==='swarmer'&&u.locationId.startsWith('EWIP_')).length,captures:ev.filter(e=>e.kind==='position-claimed').map(e=>e.positionId)});
  }catch(e){error={phase:step,message:e.message,stack:e.stack};break;}
}
const report={scenario:'18 host swarmers assault east wall, coalition strict hold, macro reinforcement, phase-4 rotation, phase-8 withdrawal',phases:rows.length,error,rows};
writeFileSync(new URL('./coordinated-standing-orders-results-07z.json',import.meta.url),JSON.stringify(report,null,2));
console.log(JSON.stringify({phases:rows.length,error,captures:rows.flatMap(r=>r.captures),totalBlocked:rows.reduce((n,r)=>n+r.blocked.length,0),rotation:rows.flatMap(r=>r.events).filter(e=>e.kind==='local-swap').length,routeDepartures:rows.flatMap(r=>r.events).filter(e=>e.kind==='zone-departure').length,routeArrivals:rows.flatMap(r=>r.events).filter(e=>e.kind==='zone-arrival').length,final:rows.at(-1)?.coalition},null,2));
if(error)process.exitCode=1;

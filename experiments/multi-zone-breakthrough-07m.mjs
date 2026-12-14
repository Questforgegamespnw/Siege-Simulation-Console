import {readFileSync,writeFileSync} from 'node:fs';
import {createInitialState} from '../src/engine/state.js';
import {resolveSiegePhase} from '../src/engine/phase-resolver.js';
import {localPath} from '../src/lib/local-network.js';
import {dispatchEastWallHostOrders} from '../src/engine/host-route-dispatch.js';
const j=p=>JSON.parse(readFileSync(new URL(p,import.meta.url)));
const cfg={routes:j('../data/scenarios/hold-until-dawn/routes.json'),fortress:j('../data/scenarios/hold-until-dawn/fortress.json'),hostTopology:j('../data/scenarios/hold-until-dawn/host-topology.json'),deployment:j('../data/scenarios/hold-until-dawn/deployment.json'),fireCoverage:j('../data/scenarios/hold-until-dawn/fire-coverage.json'),coalitionTypes:j('../data/units/coalition.json'),hostTypes:j('../data/units/host.json'),combatRules:j('../data/rules/combat.json'),rangedRules:j('../data/rules/ranged-fire.json'),innerSupportClearLanes:{'east-wall':true}};
cfg.hostTypes.unitTypes.find(t=>t.id==='swarmer').baseCP=100;
export function run({reinforce=false}={}){
 let state=createInitialState(cfg);
 const pick=(type,faction,n)=>state.units.filter(u=>u.typeId===type&&u.faction===faction).slice(0,n);
 const maa=pick('men-at-arms','coalition',1)[0],spear=pick('spearman','coalition',1)[0],arch=pick('archer','coalition',3);
 maa.locationId='EWOP_1';spear.locationId='EWOP_2';arch[0].locationId='EWIP_3';arch[1].locationId='EWIP_1';arch[2].locationId='EWIP_2';
 const swarmers=pick('swarmer','host',11);const rows=[];
 // First prove the breach through normal dispatch; then select three different physical routes.
 const targets=['DSP_1','GHIP_1','DB'];const routes=['surface','surface','tunnel'];
 const assigned=new Map();
 for(let phase=1;phase<=(reinforce?9:20);phase++){
   let orders=dispatchEastWallHostOrders(state,{fortress:cfg.fortress});
   // Coalition response: send one company from Deep Barracks to the East Wall muster.
   if(reinforce&&phase===5){const reserve=state.units.find(u=>u.faction==='coalition'&&u.locationId==='DB'&&u.typeId!=='brazier-keeper');if(reserve)orders.push({kind:'zone-move',unitId:reserve.id,to:'EWMP',route:'tunnel'});}
   // Dispatch policy is replaced only for units already inside the wall; all orders
   // continue through the authoritative resolver and ordinary combat.
   for(const u of swarmers){
     const actual=state.units.find(x=>x.id===u.id);
     if(!actual || actual.cohesion<=0)continue;
     if(assigned.has(u.id))continue;
     if(!/^EWIP_[123]$/.test(actual.locationId))continue;
     const used=new Set(assigned.values());
     const idx=targets.findIndex(t=>!used.has(t));
     if(idx<0)continue;
     const to=targets[idx],route=routes[idx];
     if(route==='tunnel' && actual.locationId!=='EWMP'){
       const existing=orders.findIndex(o=>o.unitId===u.id);
       if(existing>=0)orders.splice(existing,1);
       try{localPath(state,cfg.fortress,actual,'EWMP');orders.push({kind:'local-move',unitId:u.id,to:'EWMP'});}catch{/* Coalition muster defender denies tunnel approach */}
     }else{
       const existing=orders.findIndex(o=>o.unitId===u.id);
       if(existing>=0)orders.splice(existing,1);
       orders.push({kind:'zone-move',unitId:u.id,to,route,assault:to==='DB'});
       assigned.set(u.id,to);
     }
   }
   // A tunnel entrant already at muster can depart next phase.
   for(const u of swarmers){
     const actual=state.units.find(x=>x.id===u.id);
     if(!actual||actual.locationId!=='EWMP'||assigned.has(u.id))continue;
     if([...assigned.values()].includes('DB'))continue;
     orders=orders.filter(o=>o.unitId!==u.id);
     orders.push({kind:'zone-move',unitId:u.id,to:'DB',route:'tunnel',assault:true});
     assigned.set(u.id,'DB');
   }
   let result;
   try{result=resolveSiegePhase(state,orders,cfg);}catch(e){throw new Error(`Phase ${phase}: ${e.message}; orders ${JSON.stringify(orders)}`)}
   state=result.state;
   rows.push({phase,orders:orders.filter(o=>['zone-move','local-move'].includes(o.kind)),positions:Object.fromEntries(swarmers.map(u=>[u.id,state.units.find(x=>x.id===u.id).locationId])),events:state.events.filter(e=>e.phase===phase&&['zone-departure','zone-arrival','zone-assault-contact','zone-arrival-blocked','position-claimed'].includes(e.kind)),brokenCoalition:state.units.filter(u=>u.faction==='coalition'&&u.cohesion<=25).length});
 }
 return {rows,assigned:Object.fromEntries(assigned)};
}
if (process.argv[1] && import.meta.url===new URL('file://'+process.argv[1]).href) {
const result=run();
const defended=run({reinforce:true});
writeFileSync(new URL('./multi-zone-results-07m.json',import.meta.url),JSON.stringify({unopposedMuster:result,reinforcedMuster:defended},null,2));
console.table(result.rows.map(r=>({phase:r.phase,zoneOrders:r.orders.length,arrivals:r.events.filter(e=>e.kind==='zone-arrival'||e.kind==='zone-assault-contact').map(e=>e.to).join(','),blocked:r.events.filter(e=>e.kind==='zone-arrival-blocked').length,broken:r.brokenCoalition})));
console.log('Assigned',result.assigned);

console.log('Reinforced muster: DB arrivals',defended.rows.flatMap(r=>r.events).filter(e=>e.to==='DB'&&e.kind==='zone-assault-contact').length);

}

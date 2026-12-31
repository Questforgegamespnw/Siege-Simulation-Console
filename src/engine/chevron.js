import {defaultAbilities,defaultRules} from '../config/rules.js';
import {isHeroSuspended} from '../lib/hero-intervention.js';
import {isThuribleCommander} from '../lib/thurible.js';
import {effectiveCP} from '../lib/combat.js';

// This is a local special-ability check, not a second combat or attrition pass.
// Position threat is tracked independently of physical denial and ownership.
export function resolveChevronThreat(before,after,clusters,config){
 const ability=defaultAbilities.abilities.find(a=>a.id==='chevron-crushing-assault');
 const rules={combat:config.combatRules??defaultRules.combat,modifiers:config.modifierRules??defaultRules.modifiers};
 const max=(config.controlRules??defaultRules.control).positionThreatMaximum;
 const units=new Map(before.units.map(u=>[u.id,u]));
 const defs=new Map([...config.hostTypes.unitTypes,...config.coalitionTypes.unitTypes].map(t=>[t.id,t]));
 for(const cluster of clusters){
  for(const id of cluster.host){
   const commander=units.get(id);
   if(!isThuribleCommander(commander)||commander.cohesion<=0||isHeroSuspended(commander))continue;
   const knights=cluster.host.map(k=>units.get(k)).filter(u=>u.typeId==='black-knight'&&u.cohesion>0&&!isHeroSuspended(u)&&u.locationId===commander.locationId);
   if(knights.length<5)continue;
   const position=after.positions.find(p=>p.id===commander.locationId&&p.countsForSectorCondition&&p.controller==='coalition');
   if(!position)continue;
   const defenders=cluster.coalition.map(k=>units.get(k)).filter(u=>u.locationId===position.id&&u.cohesion>0);
   if(!defenders.length)continue;
   const cp=u=>effectiveCP(u,defs.get(u.typeId),{mode:cluster.modes?.[u.id]??'normal',suppressed:cluster.suppressed,suppressionMultiplier:cluster.suppressionMultiplier,rules})*(cluster.cpMultipliers?.[u.id]??1);
   const chevron=[commander,...knights.slice(0,5)];
   const hostCP=chevron.reduce((sum,u)=>sum+cp(u),0),coalitionCP=defenders.reduce((sum,u)=>sum+cp(u),0);
   if(coalitionCP<=0||hostCP/coalitionCP<ability.minHostToCoalitionCPRatio)continue;
   const prior=position.positionThreat??0,updated=Math.min(max,prior+ability.positionThreatTotal);
   if(prior===updated)continue;
   position.positionThreat=updated;
   after.events.push({phase:after.phase,kind:'chevron-crushing-assault',positionId:position.id,sectorId:position.sectorId,unitIds:chevron.map(u=>u.id),targetIds:defenders.map(u=>u.id),before:prior,after:updated,hostCP,coalitionCP,ratio:hostCP/coalitionCP});
  }
 }
}

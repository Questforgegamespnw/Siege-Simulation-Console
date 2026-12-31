import {resolveOrderedSiegePhase} from '../engine/siege-engine.js';
import {buildPhaseFeed,describeBlockage} from './ui-event-adapter.js';
import {buildPhaseBriefing} from './ui-narration-adapter.js';
import {projectState} from './ui-state-adapter.js';

// Presentation-only change report. All physical results come from the engine.
export function resolveDashboardPhase(scenario) {
  const before=projectState(scenario.state,scenario.unitTypes,scenario.config.controlRules);
  const result=resolveOrderedSiegePhase(structuredClone(scenario.state),scenario.config);
  const next=result.state;
  if(next.phase!==before.phase+1)throw Error('Engine did not advance exactly one phase');
  const after=projectState(next,scenario.unitTypes,scenario.config.controlRules);
  const oldUnits=new Map(before.units.map(u=>[u.id,u]));
  const oldPositions=new Map(before.positions.map(p=>[p.id,p]));
  const oldOrders=new Map(before.standingOrders.map(o=>[o.id,o]));
  const report={
    phase:next.phase,
    events:after.events.slice(before.events.length),
    movement:after.units.filter(u=>u.locationId!==oldUnits.get(u.id).locationId).map(u=>({unitId:u.id,from:oldUnits.get(u.id).locationId,to:u.locationId})),
    cohesion:after.units.filter(u=>u.cohesion!==oldUnits.get(u.id).cohesion).map(u=>({unitId:u.id,before:oldUnits.get(u.id).cohesion,after:u.cohesion})),
    positions:after.positions.filter(p=>{const old=oldPositions.get(p.id);return p.owner!==old.owner||p.contested!==old.contested||p.controlChallenge!==old.controlChallenge;}).map(p=>({id:p.id,owner:p.owner,previousOwner:oldPositions.get(p.id).owner,previousContested:oldPositions.get(p.id).contested,contested:p.contested,previousControlChallenge:oldPositions.get(p.id).controlChallenge,controlChallenge:p.controlChallenge})),
    orders:after.standingOrders.filter(o=>o.status!==oldOrders.get(o.id)?.status).map(o=>({id:o.id,verb:o.verb,unitIds:o.unitIds,status:o.status})),
    blockages:Object.values(after.commandBlockages).map(b=>({...b,explanation:describeBlockage(b.reason)})),
    melee:result.melee.map(m=>({...m,sectorId:result.discovered.melee.find(c=>c.id===m.clusterId)?.sectorId??null})),
    exterior:result.exterior,shroud:result.shroud??[],barrages:result.barrages??[]
  };
  report.feed=buildPhaseFeed(report,before,after);
  const previousFeed=scenario.eventFeed??scenario.lastPhase?.feed??[];
  report.briefing=buildPhaseBriefing({report,before,after,previousFeed,memory:scenario.lastPhase?.briefing?.memory??{},sessionId:scenario.briefingSessionId??null});
  const eventFeed=[...previousFeed,...report.feed];
  const view=projectState(next,scenario.unitTypes,scenario.config.controlRules,report,eventFeed);
  return {next,report,view};
}

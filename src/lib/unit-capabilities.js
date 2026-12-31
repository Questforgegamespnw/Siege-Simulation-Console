import {isBallista,isBlackKnight} from './ballista.js';
import {defaultHostTypes} from '../config/rules.js';
import {isShroudArcher,isWraith} from './shroud.js';
import {isFlier,isAirborne,surfacePosition} from './flight.js';
// Ordinary command eligibility only. Special actions are deliberately not implied
// by the ability to stage a unit on an existing exterior approach.
const groundAssaultTypes=new Set(['swarmer','wraith','black-knight','chevron-commander','siege-beast','thurible-priest']);
export const canGroundAssault=u=>u.faction==='host'&&groundAssaultTypes.has(u.typeId);
export const isSupportTeam=u=>u.typeId==='brazier-keeper'||u.occupancyClass==='support-team';
// Single-entity is an occupancy abstraction, not literal headcount.
export const isSingleEntity=(u,types=defaultHostTypes)=>!!u?.singleEntity||!!types?.unitTypes?.find(t=>t.id===u?.typeId)?.tags?.includes('single-entity');
export const occupiesConventionalHostSlot=(u,types)=>u?.faction==='host'&&u.cohesion>0&&!isSingleEntity(u,types);
export const ordinaryCombatProfile=(u,config)=>{
 if(!u)return false;
 const t=(u.faction==='host'?config.hostTypes:config.coalitionTypes)?.unitTypes?.find(t=>t.id===u.typeId);
 return !!t&&Number.isFinite(t.baseCP)&&Number.isFinite(t.baseAR);
};
export function availableOrders(u,state){
 if(isAirborne(u))return ['hold-position','fly-to','land'];
 if(isFlier(u))return ['hold-position','deploy-sector','return-nexus','take-flight','fly-to',...(state?.positions.some(p=>p.id===u.locationId&&surfacePosition(p))?['capture-ground']:[])];
 if(u.faction==='host')return ['hold-position','deploy-sector','return-nexus',...(canGroundAssault(u)?['assault-sector']:[]),...(isShroudArcher(u)?['shroud-arrow']:[]),...(isWraith(u)?['wraith-leap']:[]),...(isBallista(u)?['ballista-barrage','equipment-condition']:[]),...(isBlackKnight(u)?['black-knight-vault']:[]),...(!isBallista(u)?['stage-gate']:[]),...(u.typeId==='siege-beast'?['batter-gate','damage-dawnstone']:[]),...(['thurible-priest','chevron-commander'].includes(u.typeId)?['profane-ward']:[]),...(u.typeId==='chevron-commander'?['corrupt-dawnstone']:[])];
 return ['hold-position','reinforce','withdraw',...(!isSupportTeam(u)?['rotate']:[])];
}

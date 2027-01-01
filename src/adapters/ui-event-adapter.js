// Presentation only: translates existing engine facts into searchable GM records.
// Never decides movement, combat, ownership, or command legality.
const reasons=Object.freeze({
  'destination-at-capacity':'The resolver rejected the attempted destination because its capacity or frontage was occupied.',
  'frontage-full':'The attempted engagement could not fit within the available frontage.',
  'enemy-denial':'Enemy presence or defensive access prevented the attempted movement.',
  'no-local-path':'The planner could not validate a local path for the attempted movement.',
  'contested-position':'The resolver rejected the attempted movement because of contestation.',
  'movement-rejected':'The movement resolver rejected the proposed action; no more specific reason was reported.',
  'override-not-legal':'The individual override could not be executed legally.',
  'hold-anchor-displaced':'The company is no longer at its recorded hold position.',
  'local-access-unmapped':'The current outer position has no mapped connection to the inner defense. No passage is assumed.',
  'formation-slot-reserved':'The requested slot is reserved by another active formation. The exact order remains active.',
  'formation-line-full':'No free Coalition-held slot on the assigned defensive line. The company will wait or stage at the muster, engaging enemies there if necessary.',
  'formation-route-wait':'Waiting for a legal route or available staging capacity to the reserved formation slot.',
  'dawnstone-access-required':'Specialist must occupy the assigned secured Dawnstone defensive position; use assault and capture first.',
  'gate-frontage-occupied':'The single gate demolition slot remains occupied; the reserve beast waits.',
  'hero-engaged':'Company is engaged by heroes; its standing order is paused until the GM releases it.',
  'bolt-anchor-required':'Black Knight is waiting for a bolt anchor from the previous phase.',
  'vault-approach-required':'Stage the Black Knight at an approach or climb in the target sector first.',
  'ballista-out-of-coverage':'Battery must stage at an approach in the selected outer position’s sector.',
  'shroud-mark-required':'Wraiths are waiting for a successful nonfatal Shroud Arrow mark at the assigned position.',
  'shroud-arrow-out-of-coverage':'The Shroud Archer must be staged on the targeted defender’s exterior sector, and the defender must be on a surface position.',
  'flight-action-unavailable':'The selected formation cannot execute this flight action at its present location.',
  'combat-profile-incomplete':'This unit lacks a calibrated CP or attrition resistance; exposure to combat is deferred until the profile is complete.',
  'exterior-return-unavailable':'No mapped exterior return edge from this location. Interior withdrawal requires a separate route.',
  'no-exterior-access':'The assigned sector has no mapped exterior approach. Reach an interior macro entrance before continuing.',
  'no-route-candidate':'The planner found no acceptable route candidate this phase.',
  'batch-conflict':'The proposed action could not be combined with the other accepted phase actions.',
  'route-not-legal':'The planner could not establish a legal origin or destination for this route.',
  'rotation-pair-superseded':'One member of the rotation pair is no longer eligible under that assignment.',
  'rotation-not-legal':'The proposed exchange did not pass movement validation.'
});
export function describeBlockage(reason){
  return Object.hasOwn(reasons,reason)?reasons[reason]:('The engine reported an obstruction ('+String(reason??'unknown')+'); no further explanation is available.');
}
const unique=values=>[...new Set(values.filter(v=>typeof v==='string'&&v.length))];
const list=value=>Array.isArray(value)?value:value==null?[]:[value];
const display=value=>String(value??'Unknown');
const num=n=>typeof n==='number'&&Number.isFinite(n)?String(Number(n.toFixed(2))):'Unknown';
const factionName=f=>f==='host'?'Host':f==='coalition'?'Coalition':f??'Unassigned';
const verbName=v=>({'assault-east-wall':'Assault East Wall','assault-sector':'Assault sector','deploy-sector':'Stage at sector','return-nexus':'Return to Nexus','hold-position':'Hold position','take-flight':'Take flight','fly-to':'Fly / harass','land':'Land','capture-ground':'Capture ground','shroud-arrow':'Fire Shroud Arrow','wraith-leap':'Wraith Leap','ballista-barrage':'Ballista Barrage','black-knight-vault':'Vault battlements',reinforce:'Reinforce',withdraw:'Withdraw',rotate:'Rotate'}[v]??display(v));

export function projectBlockages(state){
  // Old diagnostic entries can survive order replacement/cancellation until the
  // next phase. Display only diagnostics still attached to an active assignment.
  const active=new Map((state.standingOrders??[]).filter(o=>o.status==='active').map(o=>[o.id,o]));
  return Object.values(state.commandBlockages??{}).filter(b=>{
    const o=active.get(b.orderId);
    return (o?.unitIds.includes(b.unitId)||o?.unitIds.includes(b.withUnitId))||String(b.orderId??'').startsWith('override:')&&state.companyOverrides?.[b.unitId]&&b.orderId==='override:'+(state.companyOverrides[b.unitId].sequence??0);
  }).map(b=>({...structuredClone(b),explanation:describeBlockage(b.reason)}));
}

export function buildPhaseFeed(report,before,after){
  const positions=new Map(after.positions.map(p=>[p.id,p]));
  const units=new Map(after.units.map(u=>[u.id,u]));
  const sectorNames=new Map(after.sectors.map(s=>[s.id,s.label]));
  const positionLabel=id=>positions.has(id)?(positions.get(id).label&&positions.get(id).label!==id?positions.get(id).label+' ('+id+')':id):display(id);
  const sectorLabel=id=>sectorNames.get(id)??display(id);
  const orderById=new Map([...before.standingOrders,...after.standingOrders].map(o=>[o.id,o]));
  const entries=[];
  function add({kind,category='other',priority='routine',title,detail='',facts,source='engine',unitIds=[],positionIds=[],sectorIds=[],orderId=null}){
    const refs=unique(positionIds.map(id=>typeof id==='string'&&id.startsWith('AIR:')?id.slice(4):id));
    const p=refs.filter(id=>positions.has(id));
    const u=unique(unitIds);
    const s=unique([...sectorIds,...p.map(id=>positions.get(id)?.sectorId),...refs.filter(id=>sectorNames.has(id))]);
    entries.push({id:report.phase+':'+entries.length,phase:report.phase,kind,category,priority,title,detail,
      unitIds:u,positionIds:p,sectorIds:s,factions:unique([facts?.faction,...u.map(id=>units.get(id)?.faction)]),orderId,source,facts:structuredClone(facts)});
  }
  for(const e of report.events){
    const order=orderById.get(e.orderId);
    const unitIds=unique([e.unitId,e.withUnitId,e.frontlineId,e.donorId,e.targetUnitId,...list(e.unitIds),...list(e.archerIds),...list(e.targetIds),...(e.changes??[]).map(c=>c.unitId)]);
    const positionIds=unique([e.positionId,...list(e.from),...list(e.to),...list(e.path),...(String(e.kind).startsWith('standing-order-')?[order?.targetId,...unitIds.map(id=>units.get(id)?.locationId)]:[])]);
    const sectorIds=unique([e.sectorId,e.fromZone,e.toZone]);
    const base={kind:e.kind,facts:e,unitIds,positionIds,sectorIds,orderId:e.orderId??null};
    const who=unitIds.join(', ')||'Company';
    const path=()=>positionLabel(e.from)+' → '+positionLabel(e.to);
    const target=()=>positionLabel(e.positionId??e.to??list(e.path).at(-1));
    switch(e.kind){
      case 'brazier-lit':case 'brazier-extinguished':case 'light-cleared':case 'light-consecrated':
        add({...base,category:'control',title:e.kind==='brazier-lit'?'Brazier light arrives':e.kind==='brazier-extinguished'?'Keeper light lost':e.kind==='light-cleared'?'Magical light ends':'Magical light consecrated',detail:target()+' · '+(e.reason??'GM adjudication')});break;
      case 'wraith-leap-blocked':
        add({...base,category:'combat',priority:'attention',title:'Wraith leap repelled by consecrated light',detail:target()});break;
      case 'consecrated-light':
        add({...base,category:'combat',title:'Consecrated light weakens Host',detail:who+' · Local offensive CP reduced; overlapping light does not stack.'});break;
      case 'dawnstone-ward-profaned':
        add({...base,category:'control',priority:'attention',title:'Dawnstone ward profaned',detail:target()+' · local consecration compromised; not tower corruption.'});break;
      case 'dawnstone-corruption-progress':
        add({...base,category:'combat',priority:'attention',title:'Dawnstone corruption underway',detail:'Ritual '+num(e.progress)+' / '+num(e.required)+' phases at '+target()});break;
      case 'dawnstone-base-damaged':
        add({...base,category:'combat',priority:'attention',title:'Siege Beast damages Dawnstone base',detail:e.required==null?'GM adjudicates structural objective failure.':'Demolition '+num(e.progress)+' / '+num(e.required)+' phases.'});break;
      case 'dawnstone-work-reset':
        add({...base,category:'control',title:'Dawnstone objective work interrupted',detail:'Position lost, actor gone, or order withdrawn; progress reset.'});break;
      case 'dawnstone-activated':case 'dawnstone-failed':
        add({...base,category:'control',priority:'attention',title:e.kind==='dawnstone-activated'?'Golden Barrier awakens · Coalition victory':'Dawnstone objective lost · Host victory',detail:e.reason});break;
      case 'chevron-crushing-assault':
        add({...base,category:'combat',priority:'attention',title:'Black Chevron · crushing assault',detail:target()+' · Position threat '+num(e.before)+' → '+num(e.after)+'/4; ownership still follows physical control.'});break;
      case 'thurible-blessing':
        add({...base,category:'combat',title:'Thurible blessing · '+sectorLabel(e.sectorId),detail:'Host offensive CP × '+num(e.multiplier)+'; sources '+e.sourceIds.join(', ')+'. Non-stacking.'});break;
      case 'gate-battered':case 'gate-breached':
        add({...base,category:'combat',priority:'attention',title:e.kind==='gate-breached'?'Gatehouse gate breached':'Siege Beast batters gate',detail:'Gate integrity '+num(e.before)+'% → '+num(e.after)+'%'+(e.kind==='gate-breached'?' · Mapped inner entry opens next phase; no automatic capture.':'')});break;
      case 'hero-cohesion-adjusted':
        add({...base,category:'combat',priority:'attention',title:'Heroic intervention · '+who,detail:'GM-adjudicated cohesion '+num(e.before)+'% → '+num(e.after)+'% before siege calculations.'});break;
      case 'hero-cp-reduced':
        add({...base,category:'combat',title:who+' disrupted by heroes',detail:'Offensive CP reduced by '+num(e.reductionPercent)+'% this phase; ordinary movement and attrition remain active.'});break;
      case 'hero-cp-suspended':
        add({...base,category:'orders',title:who+' engaged by heroes',detail:'Combat contribution and standing execution suspended this phase; physical position retained.'});break;
      case 'ballista-barrage':
        add({...base,category:'combat',priority:'attention',title:'Ballista barrage · '+target(),detail:'Archer ranged CP × '+num(e.archerRangedCPMultiplier)+' this phase · bolt anchor usable next phase. No direct damage.'});break;
      case 'black-knight-vault':
        add({...base,category:'combat',priority:'attention',title:who+' vaulted '+target(),detail:'Bolt-assisted wall entry · contact, not capture.'});break;
      case 'shroud-arrow':
        add({...base,category:'combat',priority:'attention',title:'Shroud Arrow · '+target(),detail:e.targetUnitId+' · '+num(e.rangedCP)+' ranged CP · '+(e.marked?'Nonfatal mark: leap available next phase':'No surviving mark')});break;
      case 'shroud-arrow-blocked':
        add({...base,category:'orders',priority:'attention',title:who+' · shot obstructed',detail:'Target no longer in firing coverage after movement.'});break;
      case 'wraith-leap':
        add({...base,category:'combat',priority:'attention',title:who+' infiltrated '+target(),detail:'Mark-based entry · physical contact, not capture.'});break;
      case 'air-takeoff':case 'air-fly':case 'air-land':
        add({...base,category:'movement',title:who+(e.kind==='air-takeoff'?' took flight':e.kind==='air-land'?' landed':' flew to '+target()),detail:target()+(e.kind==='air-land'?' · Ground occupancy, not automatic capture.':' · Airborne; no ground occupancy.')});break;
      case 'movement':
        add({...base,category:'movement',title:who+' moved',detail:path()});break;
      case 'zone-departure':
        add({...base,category:'movement',title:who+' departed',detail:path()+' · En route'});break;
      case 'zone-arrival':
        add({...base,category:'movement',title:who+' arrived',detail:path()});break;
      case 'movement-queued':
        add({...base,category:'movement',title:who+' queued for movement',detail:'Destination: '+target()});break;
      case 'local-swap':
        add({...base,category:'movement',title:'Companies rotated',detail:unitIds.map((id,i)=>id+': '+positionLabel(e.from[i])+' → '+positionLabel(e.to[i])).join(' · ')});break;
      case 'local-reposition':
        add({...base,category:'movement',title:who+' repositioned',detail:list(e.path).map(positionLabel).join(' → ')});break;
      case 'assault-contact': case 'interior-assault-contact': case 'local-assault-contact': case 'zone-assault-contact':
        add({...base,category:'combat',priority:'attention',title:who+' made assault contact',detail:'At '+target()+' · Contact is not capture.'});break;
      case 'capture-committed':
        add({...base,category:'control',title:who+' committed to capture',detail:target()+' · Ownership not yet resolved.'});break;
      case 'position-claimed':
        add({...base,category:'control',priority:'attention',title:factionName(e.faction)+' claimed '+target(),detail:'Engine confirmed ownership.'});break;
      case 'position-contested':
        add({...base,category:'control',priority:'attention',title:factionName(e.faction)+' issued a control challenge',detail:target()+' · Ownership is unchanged by the declaration itself.'});break;
      case 'capture-failed':
        add({...base,category:'control',priority:'attention',title:'Capture failed at '+target(),detail:who+' · Engine did not confirm capture.'});break;
      case 'zone-arrival-blocked':
        add({...base,category:'orders',priority:'attention',title:who+' could not arrive',detail:'Destination '+target()+'; arrival deferred. Engine did not report a specific cause.'});break;
      case 'standing-order-blocked':
        add({...base,category:'orders',priority:'attention',title:who+' · assignment obstructed',detail:(order?verbName(order.verb)+(['assault-sector','deploy-sector'].includes(order.verb)?' · '+sectorLabel(order.targetId):'')+' · ':'')+describeBlockage(e.reason)});break;
      case 'standing-order-unblocked':
        add({...base,category:'orders',priority:'attention',title:who+' · previous obstruction cleared',detail:'The recorded blockage is no longer present; this does not guarantee movement or completion.'});break;
      case 'combat-resolved': {
        const sector=report.melee.find(m=>m.clusterId===e.clusterId)?.sectorId;
        add({...base,sectorIds:unique([...sectorIds,sector]),category:'combat',priority:'attention',title:'Melee resolved · '+(sector?sectorLabel(sector):display(e.clusterId)),detail:'Coalition '+num(e.coalitionCP)+' CP / Host '+num(e.hostCP)+' CP · '+(e.changes??[]).filter(c=>c.after!==c.before).length+' combat cohesion changes (before replacements).'+(e.cpMultipliers?' · Wraith arrival disruption: '+Object.entries(e.cpMultipliers).map(([id,m])=>id+' × '+m).join(', '):'')});break;
      }
      case 'exterior-fire':
        add({...base,category:'combat',priority:'attention',title:'Exterior fire · '+sectorLabel(e.sectorId),detail:num(e.rangedCP)+' ranged CP / '+num(e.exposedMass)+' exposed CP · '+(e.changes??[]).filter(c=>c.after!==c.before).length+' combat cohesion changes (before replacements).'});break;
      case 'swarmer-replacement':
        add({...base,positionIds:unique([...positionIds,units.get(e.frontlineId)?.locationId,units.get(e.donorId)?.locationId]),category:'reinforcement',title:e.frontlineId+' received replacements',detail:e.donorId+' donated '+num(e.amount)+' cohesion points.'});break;
      default:
        add({...base,title:'Engine event · '+display(e.kind),detail:'Unmapped event; inspect recorded facts.'});
    }
  }
  // Snapshot comparisons are net outcomes, not extra engine actions.
  for(const p of report.positions){
    const facts=[];
    const rawClaim=report.events.some(e=>e.kind==='position-claimed'&&e.positionId===p.id&&e.faction===p.owner);
    if(p.previousOwner!==p.owner&&!rawClaim)facts.push('Ownership: '+factionName(p.previousOwner)+' → '+factionName(p.owner));
    if(p.previousContested!==p.contested)facts.push(p.contested?'Physical contestation began':'Physical contestation cleared');
    if(p.previousControlChallenge!==p.controlChallenge)facts.push(p.controlChallenge?'Control challenge active':'Control challenge cleared');
    if(facts.length)add({kind:'position-state-changed',category:'control',priority:'attention',title:positionLabel(p.id)+' · state changed',detail:facts.join(' · '),source:'snapshot',facts:p,positionIds:[p.id],unitIds:positions.get(p.id)?.occupantUnitIds??[]});
  }
  for(const c of report.cohesion){
    const u=units.get(c.unitId);const threshold=after.breakThreshold;
    const depleted=c.before>0&&c.after<=0;
    const broken=c.before>threshold&&c.after<=threshold&&!depleted;
    const rallied=c.before<=threshold&&c.after>threshold;
    const priority=depleted||broken||rallied?'attention':'routine';
    add({kind:'cohesion-changed',category:'cohesion',priority,title:c.unitId+(depleted?' · depleted':broken?' · broke cohesion threshold':rallied?' · above cohesion threshold':' · cohesion changed'),detail:num(c.before)+'% → '+num(c.after)+'% (net phase result)',source:'snapshot',facts:c,unitIds:[c.unitId],positionIds:[u?.locationId]});
  }
  for(const o of report.orders){
    const order=orderById.get(o.id);
    add({kind:'order-status-changed',category:'orders',priority:'attention',title:verbName(o.verb)+' · '+o.status,detail:o.unitIds.join(', '),source:'snapshot',facts:o,unitIds:o.unitIds,orderId:o.id,positionIds:[order?.targetId],sectorIds:sectorNames.has(order?.targetId)?[order.targetId]:[]});
  }
  for(const s of after.sectors){
    const prev=before.sectors.find(x=>x.id===s.id);
    if(prev&&s.condition!==null&&prev.condition!==s.condition)add({kind:'sector-condition-changed',category:'control',priority:'attention',title:s.label+' · condition changed',detail:prev.condition+'/6 → '+s.condition+'/6',source:'snapshot',facts:{sectorId:s.id,before:prev.condition,after:s.condition},sectorIds:[s.id]});
  }
  return entries;
}

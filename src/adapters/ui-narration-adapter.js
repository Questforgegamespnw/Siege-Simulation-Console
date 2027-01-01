import {readFileSync} from 'node:fs';
const bank=JSON.parse(readFileSync(new URL('../../data/narration/phase-passages.json',import.meta.url),'utf8'));
const unique=a=>[...new Set(a.filter(Boolean))];
const join=a=>a.length>1?a.slice(0,-1).join(', ')+' and '+a.at(-1):a[0]??'the battlefield';
const sectorLabel=s=>s?(/^the /i.test(s)?s:'the '+s):'the battlefield';
function spokenPositions(places){
  const numbered=places.map(p=>/^(.*) (Outer|Inner) Position (\d+)$/.exec(p));
  if(numbered.length&&numbered.every(m=>m&&m[1]===numbered[0][1]&&m[2]===numbered[0][2])){
    const zone=numbered[0][2].toLowerCase(),numbers=numbered.map(m=>m[3]);
    return zone+' position'+(numbers.length===1?'':'s')+' '+join(numbers)+' of '+sectorLabel(numbered[0][1]);
  }
  return join(places.map(p=>p.endsWith(' Muster Point')?'the muster point at '+sectorLabel(p.slice(0,-13)):p));
}
const contactKinds=new Set(['assault-contact','interior-assault-contact','local-assault-contact','zone-assault-contact']);

// The bank contains complete authored alternatives. Eligibility uses recorded
// events and projected state only. Narrative memory is not passed to the engine.
export function buildPhaseBriefing({report,before,after,previousFeed=[],memory={},sessionId=null}){
  const positions=new Map(after.positions.map(p=>[p.id,p]));
  const units=new Map(after.units.map(u=>[u.id,u]));
  const sectors=new Map(after.sectors.map(s=>[s.id,s.label]));
  const groups=new Map();
  const destination=e=>positions.get(e.facts.positionId??e.facts.to??e.facts.path?.at(-1)??e.positionIds.at(-1));
  const side=e=>units.get(e.facts.unitId??e.unitIds[0])?.faction??e.facts.faction;
  const rank=(key,priority,e,{p=destination(e),sector=p?.sectorId??e.sectorIds.at(-1),refs=[p?.id],topic=key}={})=>{
    if(!Object.hasOwn(bank.passages,key))return;
    const groupKey=key+':'+(sector??'battlefield');
    let g=groups.get(groupKey);
    if(!g){g={key,groupKey,priority,sector,topic,events:[],positions:[]};groups.set(groupKey,g);}
    if(!g.events.some(x=>x.id===e.id))g.events.push(e);
    g.positions=unique([...g.positions,...refs]);
  };
  const previous=previousFeed.filter(e=>e.phase===report.phase-1);
  const contacts=new Set(report.feed.filter(e=>contactKinds.has(e.kind)).map(e=>e.facts.unitId+'|'+destination(e)?.id));
  for(const e of report.feed){
    const f=e.facts??{},p=destination(e),faction=side(e);
    switch(e.kind){
      case 'brazier-lit':rank('brazier-lit',80,e,{topic:'light'});break;
      case 'brazier-extinguished':rank('brazier-extinguished',87,e,{topic:'light'});break;
      case 'light-cleared':rank('light-cleared',75,e,{topic:'light'});break;
      case 'dawnstone-ward-profaned':rank('dawnstone-ward-profaned',96,e,{topic:'dawnstone'});break;
      case 'dawnstone-corruption-progress':rank('dawnstone-corruption-progress',105,e,{topic:'dawnstone'});break;
      case 'dawnstone-base-damaged':rank('dawnstone-base-damaged',105,e,{topic:'dawnstone'});break;
      case 'dawnstone-activated':rank('dawnstone-activated',125,e,{p:null,sector:'dawnstone',refs:[],topic:'dawnstone'});break;
      case 'dawnstone-failed':rank('dawnstone-failed',125,e,{p:null,sector:'dawnstone',refs:[],topic:'dawnstone'});break;
      case 'chevron-crushing-assault':rank('chevron-crushing-assault',99,e,{topic:'chevron'});break;
      case 'thurible-blessing':rank('thurible-blessing',72,e,{p:null,sector:f.sectorId,refs:[],topic:'thurible'});break;
      case 'gate-battered':rank('gate-battered',87,e,{p:null,sector:'gatehouse',refs:[],topic:'gate'});break;
      case 'gate-breached':rank('gate-breached',110,e,{p:null,sector:'gatehouse',refs:[],topic:'gate'});break;
      case 'shroud-arrow':if(f.marked)rank('shroud-mark',77,e,{topic:'shroud'});else rank('shroud-fire',65,e,{topic:'shroud'});break;
      case 'ballista-barrage':rank('ballista-barrage',81,e,{topic:'siege-barrage'});break;
      case 'black-knight-vault':rank('black-knight-vault',90,e,{topic:'vault'});break;
      case 'wraith-leap':rank('wraith-leap',89,e,{topic:'infiltration'});break;
      case 'air-fly':if(p&&p.sectorId)rank('air-arrival',72,e,{topic:'flight'});break;
      case 'air-land':if(p&&p.sectorId)rank('air-landing',83,e,{topic:'flight'});break;
      case 'movement': {
        if(contacts.has(f.unitId+'|'+p?.id))break; // the contact is the more useful lens
        const from=positions.get(f.from);
        if(faction==='host'&&p?.zone==='approach')rank('host-approach',55,e,{topic:'advance'});
        else if(faction==='host'&&units.get(f.unitId)?.typeId==='swarmer'&&p?.zone==='climbing')rank('host-climb',73,e,{topic:'advance'});
        else if(faction==='host'&&from?.zone==='outer'&&p?.zone==='inner')rank('host-interior',88,e,{topic:'advance'});
        else if(p&&p.id!=='HN'&&p.id!=='DB'&&!report.feed.some(x=>x.kind==='local-swap'&&x.unitIds.includes(f.unitId)))rank('movement',15,e);
        break;
      }
      case 'zone-departure':
        if(faction==='coalition'&&p)rank('coalition-departure',45,e);break;
      case 'zone-arrival':
        if(faction==='coalition'&&p)rank('coalition-arrival',70,e);break;
      case 'local-swap':
        if(faction==='coalition')rank('rotation',65,e,{p:null,sector:e.sectorIds.at(-1),refs:e.positionIds});break;
      case 'assault-contact':case 'interior-assault-contact':case 'local-assault-contact':case 'zone-assault-contact':
        if(!p)break;
        if(faction==='coalition')rank('coalition-contact',82,e,{topic:'contact'});
        else if(faction==='host')rank(p.zone==='outer'&&e.kind==='assault-contact'?'host-outer-contact':'host-contact',83,e,{topic:'advance'});
        break;
      case 'position-claimed':
        // Do not present an intermediate claim as final ownership.
        if(p?.owner===f.faction&&['host','coalition'].includes(f.faction))rank(f.faction+'-claim',100,e,{topic:'ownership'});
        break;
      case 'capture-failed':
        if(p?.owner==='coalition'&&faction==='host')rank('host-capture-failed',90,e,{topic:'defense'});break;
      case 'position-state-changed':
        if(p&&f.previousOwner!==f.owner&&p.owner===f.owner&&((f.owner==='host'&&f.previousOwner==='coalition')||(f.owner==='coalition'&&f.previousOwner==='host'))&&!report.feed.some(x=>x.kind==='position-claimed'&&x.facts.positionId===p.id&&x.facts.faction===f.owner))rank(f.owner+'-claim',100,e,{topic:'ownership'});
        if(f.previousContested!==f.contested)rank(f.contested?'contested':'contest-cleared',86,e,{topic:'contestation'});
        break;
      case 'combat-resolved': {
        const both=e.factions.includes('coalition')&&e.factions.includes('host');
        if(!both||!(f.coalitionCP>0&&f.hostCP>0))break;
        if(f.airborneHostIds?.length){rank('air-engagement',79,e,{p:null,sector:e.sectorIds[0],refs:[],topic:'melee'});break;}
        const prior=previous.find(x=>x.kind==='combat-resolved'&&x.facts.clusterId===f.clusterId&&['coalition','host'].every(side=>x.unitIds.some(id=>units.get(id)?.faction===side&&e.unitIds.includes(id))));
        rank(prior?'melee-sustained':'melee',prior?65:78,e,{p:null,sector:e.sectorIds[0],refs:[],topic:'melee'});
        if(prior){const g=groups.get('melee-sustained:'+(e.sectorIds[0]??'battlefield'));if(g)g.previousEventIds=unique([...(g.previousEventIds??[]),prior.id]);}
        break;
      }
      case 'exterior-fire':
        if(f.rangedCP>0&&f.targetIds?.length&&f.archerIds?.length&&f.archerIds.every(id=>units.get(id)?.typeId==='archer'))rank('exterior-fire',74,e,{p:null,sector:e.sectorIds[0],refs:[],topic:'ranged'});break;
      case 'cohesion-changed':
        if(!['coalition','host'].includes(faction))break;
        if(f.before>0&&f.after<=0)rank(faction+'-depleted',96,e,{topic:'cohesion'});
        else if(f.before>after.breakThreshold&&f.after<=after.breakThreshold)rank(faction+'-broken',94,e,{topic:'cohesion'});
        else if(f.before<=after.breakThreshold&&f.after>after.breakThreshold)rank('cohesion-recovered',89,e,{topic:'cohesion'});
        break;
      case 'swarmer-replacement':
        if(f.amount>0)rank('replacement',68,e,{p:positions.get(units.get(f.frontlineId)?.locationId),topic:'replacement'});break;
      // Diagnostics, ratings, commitments, and order transitions stay GM-only.
    }
  }
  const nextMemory={...memory};
  const entries=[...groups.values()].sort((a,b)=>b.priority-a.priority||a.groupKey.localeCompare(b.groupKey)).map(g=>{
    const variants=bank.passages[g.key],last=memory[g.groupKey];
    const variant=Number.isInteger(last)?(last+1)%variants.length:0;
    nextMemory[g.groupKey]=variant;
    const places=g.positions.map(id=>positions.get(id)?.label??id);
    const params={sector:sectorLabel(sectors.get(g.sector)),positions:spokenPositions(places)};
    const render=t=>t.replace(/\{(sector|positions)\}/g,(_,k)=>params[k]);
    return {id:report.phase+':'+g.groupKey,templateId:g.key,topic:g.topic,priority:g.priority,
      sectorId:g.sector??null,sectorLabel:sectors.get(g.sector)??'Battlefield',
      text:render(variants[variant]),alternatives:variants.filter((_,i)=>i!==variant).map(render),
      eventIds:g.events.map(e=>e.id),previousEventIds:g.previousEventIds??[],
      unitIds:unique(g.events.flatMap(e=>e.unitIds)),positionIds:g.positions,
      gmContext:g.events.map(e=>({id:e.id,title:e.title,detail:e.detail}))};
  });
  const primary=[];
  for(const e of entries){
    if(primary.length===2)break;
    if(primary.some(x=>x.topic===e.topic&&x.sectorId===e.sectorId))continue;
    // A capture/defense beat and a new clash can coexist; avoid spending the
    // second slot on generic movement when a richer event is available.
    primary.push(e);
  }
  return {phase:report.phase,sessionId,bankVersion:bank.version,primaryIds:primary.map(e=>e.id),entries,memory:nextMemory};
}

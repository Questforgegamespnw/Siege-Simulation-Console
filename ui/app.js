 'use strict';
(async()=>{
const $=id=>document.getElementById(id);
async function load(path){const r=await fetch(path,{cache:'no-store'});if(!r.ok)throw Error(path+' '+r.status);return r.json()}
try {
let [S,T]=await Promise.all([load('/api/state'),load('/api/topology')]);
const sectors=['west-wall','gatehouse','east-wall','residential','dawnstone','deep-barracks'];
const names=Object.fromEntries(S.sectors.map(s=>[s.id,s.label]));
let positions=S.positions;
const hostNodeIds=new Set((T.host.nodes??T.host.hostNodes??[]).map(n=>n.id));
const labels={'swarmer':'Swarmers','harpy':'Harpies','wraith':'Wraiths','black-knight':'Black Knights','archer':'Archers','men-at-arms':'Men-at-Arms','spearman':'Spearmen','brazier-keeper':'Brazier Keepers','chevron-commander':'Thurible Commander','dragon':'Dragon','thurible-priest':'Thurible Priest','shroud-archer':'Shroud Archers','shroud-ballista':'Ballista batteries','siege-beast':'Siege Beasts'};
const readUnits=()=>S.units.map(u=>({...u,f:u.faction,loc:u.airAnchorId??u.locationId,type:labels[u.typeId]||u.typeId,coh:u.cohesion}));
const orderLabels={'hold-position':'Hold','assault-east-wall':'Assault','assault-sector':'Assault','deploy-sector':'Deploy to approach','return-nexus':'Return to Nexus','reinforce':'Reinforce','withdraw':'Withdraw','rotate':'Rotate','take-flight':'Take flight','fly-to':'Fly / harass','land':'Land here','capture-ground':'Capture current ground','shroud-arrow':'Fire Shroud Arrow','wraith-leap':'Wraith Leap','ballista-barrage':'Barrage position','black-knight-vault':'Vault battlements','equipment-condition':'GM: Set battery condition','hero-intervention':'GM: Heroic intervention','stage-gate':'Stage at gate','batter-gate':'Batter gate','profane-ward':'Profane ward','corrupt-dawnstone':'Corrupt Dawnstone','damage-dawnstone':'Damage Dawnstone base'};
const readOrders=()=>S.standingOrders.map(o=>{
 const blocks=(S.blockageDetails??[]).filter(b=>b.orderId===o.id);
 return {id:o.id,f:o.faction,type:o.deploymentMode==='formation'?'Fill defensive line':orderLabels[o.verb]||o.verb,ids:o.unitIds,formation:o.deploymentMode==='formation',allocations:o.formationTargets??{},target:(['assault-sector','assault-east-wall','deploy-sector'].includes(o.verb)?names[o.targetId??'east-wall']:o.targetId)??(o.verb==='rotate'?'Exchange positions':'Current positions'),state:o.status,
 reason:blocks.length?blocks.length+' blockage'+(blocks.length===1?'':'s')+' · '+[...new Set(blocks.map(b=>b.reason))].join(', '):'',
 blockageText:blocks.map(b=>b.unitId+': '+b.explanation+' ['+b.reason+']').join('; ')};
});
let units=readUnits(),orders=readOrders(),busy=false;
let logs=S.eventFeed??[];let briefingPrefs={key:null,ack:[],variants:{}};let selected=new Set(),anchor=null,active='east-wall',expanded=new Set(['zone:east-wall:outer','pool:host:Swarmers','pool:coalition:Archers']);
function updateState(result){
 S=result;positions=S.positions;units=readUnits();orders=readOrders();logs=S.eventFeed??[];cond=readConditions();
 selected=new Set([...selected].filter(id=>unit(id)?.coh>0));if(!selected.has(anchor))anchor=null;
 render();
}
async function submitCommand(command){
 if(busy)return;busy=true;
 const buttons=[...$('modalBody').querySelectorAll('button,select')];buttons.forEach(b=>b.disabled=true);
 $('closeModal').disabled=true;
 try{
  const r=await fetch('/api/orders',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(command)});
  const result=await r.json();if(!r.ok)throw Error(result.error||'Command rejected');
  updateState(result);$('modal').close();status((command.action==='light-control'?'Light updated':command.action==='dawnstone-control'?'Objective adjudicated':command.action==='equipment-condition'?'Battery condition updated':command.action==='hero-intervention'?'Heroic intervention updated':'Assignment updated')+' · Phase '+S.phase+' unchanged');
 }catch(e){$('commandError').textContent=e.message+' · Refresh state if connection was interrupted.';}
 finally{busy=false;buttons.forEach(b=>b.disabled=false);$('closeModal').disabled=false;}
}
function issue(preferredVerb){
 if(!selected.size||busy)return;
 const ids=[...selected],us=ids.map(unit),faction=us[0].f;
 const choices=(us[0].availableOrders??['hold-position']).filter(v=>us.every(u=>(u.availableOrders??['hold-position']).includes(v))&&(v!=='rotate'||ids.length===2)&&(!us.some(u=>u.coh<=0)||v==='equipment-condition'));
 if(ids.length===1&&us[0].canHeroIntervene)choices.push('hero-intervention');
 const canForm=faction==='coalition'&&us.every(u=>u.typeId!=='brazier-keeper');
 const replaced=ids.filter(id=>orderFor(id)).length;
 modal('Issue '+faction+' order',`<form id="commandForm" class="form-grid"><p>${esc(ids.join(', '))}</p><label>Order<select id="verb">${choices.map(v=>`<option value="${v}">${orderLabels[v]}</option>`).join('')}</select></label><div id="targetFields"></div><div id="commandNotice" class="notice">${replaced?replaced+' selected companies have assignments that this command will replace. ':''}Registers intent only. The engine executes legal moves and combat on Resolve phase.</div><p id="commandError" role="alert" style="color:var(--red)"></p><div class="dialog-actions"><button type="submit" class="primary">Register order</button></div></form>`);
 function targetFields(){const v=$('verb').value;$('commandNotice').textContent=v==='hero-intervention'?'GM adjudication only. This does not replace an active assignment or advance the siege phase.':v==='equipment-condition'?'Immediate equipment adjustment; no phase advancement.':(replaced?replaced+' selected companies have assignments that this command will replace. ':'')+'Registers intent only. The engine executes legal moves and combat on Resolve phase.';if(['assault-sector','deploy-sector'].includes(v)){
 $('targetFields').innerHTML=`<label>Target sector<select id="target" required><option value="">Choose a sector</option>${sectors.filter(id=>v!=='deploy-sector'||T.host.nodes.some(n=>n.kind==='approach'&&n.sectorId===id)).map(id=>'<option value="'+esc(id)+'">'+esc(names[id])+'</option>').join('')}</select></label><small>Approach and advance only via existing legal routes. ${v==='deploy-sector'?'Approach staging only; no automatic climb, flight or attack. Incomplete combat profiles must wait.':'Dawnstone and Deep Barracks require interior access.'}</small>`;
 }else if(v==='shroud-arrow'){
 const targets=units.filter(u=>u.f==='coalition'&&u.coh>0&&positions.some(p=>p.id===u.loc&&['outer','inner','single'].includes(p.zone)));
 $('targetFields').innerHTML=`<label>Defender<select id="target" required><option value="">Choose a defender</option>${targets.map(u=>'<option value="'+esc(u.id)+'">'+esc(u.id+' · '+u.type+' · '+u.loc+' · '+u.coh+'%')+'</option>').join('')}</select></label><small>Persistent fire from a staged approach in the same sector. Surviving hits create next-phase leap marks. No suppression.</small>`;
 }else if(['profane-ward','corrupt-dawnstone','damage-dawnstone'].includes(v)){
 const ps=positions.filter(p=>p.sectorId==='dawnstone'&&p.zone==='single');
 $('targetFields').innerHTML='<label>Objective position<select id="target" required><option value="">Choose secured position</option>'+ps.map(p=>'<option value="'+esc(p.id)+'" '+(us[0].loc===p.id?'selected':'')+'>'+esc(p.label)+'</option>').join('')+'</select></label><small>Requires physical occupation of a secured Host-controlled Dawnstone position. Assault and capture first. '+(v==='corrupt-dawnstone'?'Commander only; ritual progress pauses during heroic suspension.':v==='profane-ward'?'Local ward only; cannot corrupt the tower.':'Three uninterrupted demolition phases disable the base. Interruption resets progress.')+'</small>';
 }else if(v==='batter-gate'||v==='stage-gate'){
 $('targetFields').innerHTML=v==='batter-gate'?'<p>Advance to the gate approach, then batter the gate each phase. Only one beast can attack; a hero-engaged beast retains the slot.</p>':'<p>Move to the gate approach alongside the Siege Beast. Hold here upon arrival.</p>';
 }else if(v==='hero-intervention'){
 const u=us[0],pending=u.projectedHeroCohesion??u.coh;
 $('targetFields').innerHTML=`<p>Current cohesion: <b>${u.coh}%</b>${pending!==u.coh?' · Queued: '+pending+'%':''}</p>${u.canHeroSuspend?`<label><input type="checkbox" id="heroSuspended" ${u.heroSuspended?'checked':''}> Engaged by heroes — suspend CP and orders</label>`:`<label>Host combat CP reduction (%)<input id="heroReduction" type="number" min="0" max="99" step="any" required value="${u.heroCPReductionPercent??0}"></label><small>Partial disruption only: movement, physical frontage and ordinary attrition remain active. Set to 0 to release.</small>`}<label>Cohesion after heroic actions (%)<input id="heroCohesion" type="number" min="0" max="100" step="any" required value="${esc(pending)}"></label><small>Set the projected total after all player actions; it replaces this unit's previous queued value. Set it to current cohesion to clear the queue. Applied before the next phase. Suspension or reduction remains until cleared; standing orders are retained.</small>`;
 }else if(v==='equipment-condition'){
 $('targetFields').innerHTML='<label>Battery condition (%)<input id="condition" type="number" min="0" max="100" step="any" required value="'+esc(us[0].coh)+'"></label><small>Immediate GM adjustment for sabotage or correction. Zero disables fire. No automatic attrition.</small>';
 }else if(v==='ballista-barrage'||v==='black-knight-vault'){
 const ps=positions.filter(p=>p.zone==='outer');
 $('targetFields').innerHTML=`<label>Target outer position<select id="target" required><option value="">Choose a position</option>${ps.map(p=>'<option value="'+esc(p.id)+'">'+esc(p.label+((p.boltAnchorBatteryIds??[]).length?' · BOLT ANCHOR':''))+'</option>').join('')}</select></label><small>${v==='ballista-barrage'?'Stage battery in the same sector first. Persistent barrage reduces Archer ranged CP 20% and creates a next-phase bolt anchor.':'Stage Knight at approach/climb in the same sector. Vault skips remaining climb; no automatic capture.'}</small>`;
 }else if(v==='wraith-leap'){
 const ps=positions.filter(p=>['outer','inner','single'].includes(p.zone));
 $('targetFields').innerHTML=`<label>Leap target<select id="target" required><option value="">Choose a position</option>${ps.map(p=>'<option value="'+esc(p.id)+'">'+esc(p.label+((p.shroudMarkedUnitIds??[]).length?' · MARKED':' · awaiting mark'))+'</option>').join('')}</select></label><small>One phase from a valid origin using an active Shroud mark. Waits if no mark. Does not automatically capture.</small>`;
 }else if(v==='fly-to'){
 const ps=positions.filter(p=>['outer','inner','single'].includes(p.zone)||p.id==='HN');
 $('targetFields').innerHTML=`<label>Air target<select id="target" required><option value="">Choose a destination</option>${ps.map(p=>'<option value="'+esc(p.id)+'">'+esc((names[p.sectorId]||'Host reserve')+' · '+p.label)+'</option>').join('')}</select></label><small>Grounded units take off first, then fly to the selected position next phase. Airborne contact fights without occupying the ground. Fly to Nexus to return.</small>`;
 }else if(v==='reinforce'||v==='withdraw'){
 const ps=positions.filter(p=>!hostNodeIds.has(p.id));
 $('targetFields').innerHTML=`${v==='reinforce'&&canForm?`<label>Deployment mode<select id="deploymentMode"><option value="exact" ${ids.length===1?'selected':''}>Exact position</option><option value="formation" ${ids.length>1?'selected':''}>Fill defensive line</option></select></label>`:''}<label>Destination position<select id="target" required></select></label><small id="deploymentHint"></small>`;
 const mode=v==='reinforce'&&canForm?$('deploymentMode'):null;
 function destinations(){
  const formation=mode?.value==='formation',prior=$('target').value;
  const eligible=ps.filter(p=>!formation||['outer','inner','single'].includes(p.zone));
  $('target').innerHTML='<option value="">Choose a position</option>'+eligible.map(p=>`<option value="${esc(p.id)}">${esc(names[p.sectorId]||p.sectorId)} · ${esc(p.id)} · ${esc(p.label)}</option>`).join('');
  if(eligible.some(p=>p.id===prior))$('target').value=prior;
  $('deploymentHint').textContent=formation?'Anchor first; fill available Coalition-held slots. If none are available, companies can stage and fight at the muster.':'Exact destination; capacity and route legality still apply.';
 }
 if(mode)mode.onchange=destinations;destinations();
 }else $('targetFields').innerHTML=v==='return-nexus'?'<p>Return through accessible secured exits and mapped exterior stages to the Host Nexus.</p>':v==='take-flight'?'<p>Spend one phase taking off in place.</p>':v==='land'?'<p>Spend one phase landing at the current air anchor, subject to ground frontage. Landing does not capture.</p>':v==='capture-ground'?'<p>Commit to capture at each selected landed unit’s current position, subject to defender denial.</p>':v==='rotate'?'<p>Exchange the two selected companies’ positions, subject to phase-time legality.</p>':'';}
 if(typeof preferredVerb==='string'&&choices.includes(preferredVerb))$('verb').value=preferredVerb;
 $('verb').onchange=targetFields;targetFields();
 $('commandForm').onsubmit=e=>{e.preventDefault();if($('verb').value==='hero-intervention'){submitCommand({action:'hero-intervention',unitId:ids[0],suspended:$('heroSuspended')?.checked??false,cpReductionPercent:Number($('heroReduction')?.value??0),projectedCohesion:Number($('heroCohesion').value),expectedPhase:S.phase});return;}if($('verb').value==='equipment-condition'){submitCommand({action:'equipment-condition',unitIds:ids,condition:Number($('condition').value),expectedPhase:S.phase});return;}submitCommand({action:'issue',faction,unitIds:ids,verb:$('verb').value,targetId:$('target')?.value,...($('verb').value==='reinforce'&&canForm?{deploymentMode:$('deploymentMode').value}:{})});};
}
function inspectOrder(id){const o=orders.find(o=>String(o.id)===String(id));if(!o||busy)return;modal('Assignment',`<p>${esc(o.type)} · ${esc(o.target)} · ${esc(o.state)}</p><p>${esc(o.blockageText??'')}</p><p>${esc(o.ids.join(', '))}</p>${o.formation?'<h3>Formation destinations</h3>'+o.ids.map(id=>'<div class="log-row">'+esc(id)+' → '+esc(o.allocations[id]??'Waiting for slot')+'</div>').join(''):''}<p id="commandError" role="alert" style="color:var(--red)"></p><div class="dialog-actions"><button id="replaceOrder">Select companies / replace</button><button id="cancelOrder">Cancel assignment</button></div>`);$('replaceOrder').onclick=()=>{selected=new Set(o.ids.filter(id=>unit(id)?.coh>0));anchor=null;render();issue()};$('cancelOrder').onclick=()=>submitCommand({action:'cancel',id:o.id});}
function summary(){
 const p=S.lastPhase;if(!p){modal('Phase '+S.phase+' · Current state','<p>No phase has been resolved yet.</p>');return;}
 const section=(name,rows)=>`<h3>${name}</h3>${rows.length?rows.map(x=>`<div class="log-row">${esc(x)}</div>`).join(''):'<p class="empty">None</p>'}`;
 modal('Phase '+p.phase+' · Resolution summary',
 `<div class="metrics"><div class="metric"><strong>${p.movement.length}</strong>Companies moved</div><div class="metric"><strong>${p.cohesion.length}</strong>Cohesion changes</div><div class="metric"><strong>${p.blockages.length}</strong>Blocked commands</div></div>`+
 section('Movement',p.movement.map(m=>m.unitId+' · '+m.from+' → '+m.to))+
 section('Cohesion',p.cohesion.map(c=>c.unitId+' · '+c.before+'% → '+c.after+'%'))+
 section('Control changes',p.positions.map(c=>c.id+' · '+(c.previousOwner??'Unassigned')+' → '+(c.owner??'Unassigned')+(c.contested?' · Contested':c.previousContested?' · Contest cleared':'')+(c.controlChallenge?' · Control challenge':c.previousControlChallenge?' · Challenge cleared':'')))+
 section('Melee',p.melee.map(m=>m.clusterId+' · Coalition '+m.coalitionCP+' CP / Host '+m.hostCP+' CP'))+
 section('Exterior fire',p.exterior.map(m=>m.sectorId+' · Ranged '+m.rangedCP+' CP / exposed '+m.exposedMass+' CP'))+
 section('Shroud Arrows',(p.shroud??[]).map(a=>a.targetUnitId+' · '+a.positionId+' · '+a.rangedCP+' CP · '+a.changes[0].loss+' cohesion loss'))+
 section('Order outcomes',p.orders.map(o=>o.verb+' · '+o.status+' · '+o.unitIds.join(', ')))+
 section('Blocked commands',p.blockages.map(b=>b.unitId+' · '+(b.explanation??b.reason)+' ['+b.reason+']'))+
 '<div class="dialog-actions"><button id="phaseLog">Phase events</button><button id="phaseBrief">Narrative briefing</button><button id="doneSummary" class="primary">Return to battlefield</button></div>');
 $('phaseLog').onclick=()=>showLog(p.phase);$('phaseBrief').onclick=showBrief;
 $('doneSummary').onclick=()=>$('modal').close();
}
function confirmPhase(){
 if(busy||S.dawnstone?.outcome)return;
 const expectedPhase=S.phase;
 modal('Resolve phase '+(expectedPhase+1),`<p>${orders.filter(o=>o.state==='active').length} active assignments. The engine will execute one siege phase, including existing transit and combat.</p><p class="notice">The running server checkpoints successful phases automatically when storage is enabled. Save / Load provides manual checkpoints and previous-state recovery.</p><p id="phaseError" role="alert"></p><div class="dialog-actions"><button id="confirmResolve" class="primary">Resolve one phase</button></div>`);
 $('confirmResolve').onclick=async()=>{
  if(busy)return;busy=true;$('confirmResolve').disabled=true;$('closeModal').disabled=true;$('resolve').disabled=true;status('Resolving phase '+(expectedPhase+1)+'…');
  try{
   const r=await fetch('/api/phase/resolve',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({expectedPhase})});
   const result=await r.json();if(!r.ok)throw Error(result.error||'Resolution rejected');
   updateState(result);summary();status('Phase '+S.phase+' resolved · authoritative state updated');
  }catch(e){$('phaseError').textContent=e.message+' · Close and refresh state before retrying.';status('Phase request failed');}
  finally{busy=false;$('closeModal').disabled=false;$('resolve').disabled=!!S.dawnstone?.outcome;}
 };
}
// The server owns all snapshots; the browser never reconstructs engine state.
async function showSaves(){
 if(busy)return;busy=true;
 modal('Session checkpoints','<p>Reading checkpoint directory…</p>');
 $('closeModal').disabled=true;
 try{renderSaves(await load('/api/saves'));}
 catch(e){modal('Session checkpoints', '<p role="alert">'+esc(e.message)+'</p>');}
 finally{busy=false;$('closeModal').disabled=false;}
}
function renderSaves(info){
 if(!info.enabled){modal('Session checkpoints','<p>Storage is disabled on this server. Start with npm start to enable recovery.</p>');return;}
 const labels={current:'Automatic recovery',previous:'Previous recovery',manual:'Manual checkpoint'};
 const detail=slot=>slot.status==='ready'?'Phase '+slot.phase+' · '+new Date(slot.savedAt).toLocaleString():slot.status==='missing'?'Not yet saved':'Unavailable · '+slot.error;
 modal('Session checkpoints', '<p class="notice">Orders and resolved phases are saved automatically. A manual checkpoint is independent of automatic recovery.</p>'+
 Object.entries(labels).map(([key,label])=>'<div class="log-row"><strong>'+label+'</strong><p>'+esc(detail(info.slots[key]))+'</p></div>').join('')+
 '<p id="saveError" role="alert"></p><div class="dialog-actions"><button id="saveManual" class="primary">Save manual checkpoint</button><button id="loadManual" '+(info.slots.manual.status==='ready'?'':'disabled')+'>Restore manual</button><button id="loadPrevious" '+(info.slots.previous.status==='ready'?'':'disabled')+'>Restore previous</button><button id="newSiege">Start fresh siege</button></div>');
 $('saveManual').onclick=()=>checkpointAction(info,'manual',true);
 $('loadManual').onclick=()=>checkpointAction(info,'manual',false);
 $('loadPrevious').onclick=()=>checkpointAction(info,'previous',false);
 $('newSiege').onclick=()=>checkpointAction(info,'new',false);
}
async function checkpointAction(info,slot,saving){
 if(busy)return;
 if(saving&&info.slots.manual.status!=='missing'&&!window.confirm('Replace the existing manual checkpoint?'))return;
 if(!saving&&!window.confirm(slot==='new'?'Start a fresh siege at phase 0? The current state becomes previous recovery. Your manual checkpoint stays intact.':'Restore this checkpoint? The current state becomes previous recovery. Your manual checkpoint stays intact.'))return;
 busy=true;const buttons=[...$('modalBody').querySelectorAll('button')], prior=buttons.map(b=>b.disabled);
 buttons.forEach(b=>b.disabled=true);$('closeModal').disabled=true;
 try{
  const r=await fetch(saving?'/api/save':'/api/load',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({slot,revision:info.revision})});
  const result=await r.json();if(!r.ok)throw Error(result.error||'Checkpoint request failed');
  if(saving){renderSaves(result);status('Manual checkpoint saved · Phase '+S.phase);}
  else{selected.clear();anchor=null;briefingPrefs={key:null,ack:[],variants:{}};try{sessionStorage.removeItem('hud-briefing-v1');}catch{}updateState(result);$('modal').close();status((slot==='new'?'Fresh siege started':'Checkpoint restored')+' · Phase '+S.phase);}
 }catch(e){$('saveError').textContent=e.message+' · Close and reopen Save / Load to refresh checkpoint status.';}
 finally{busy=false;buttons.forEach((b,i)=>b.disabled=prior[i]);$('closeModal').disabled=false;}
}
function showBrief(){
 const p=S.lastPhase,b=p?.briefing;
 if(!p){modal('Narrative briefing','<p>No phase has been resolved yet.</p>');return;}
 syncBriefingPrefs();
 const scroll=$('modalBody').scrollTop;
 const primary=(b?.entries??[]).filter(e=>b.primaryIds.includes(e.id)),extras=(b?.entries??[]).filter(e=>!b.primaryIds.includes(e.id));
 modal('Phase '+p.phase+' · Narrative briefing',`<div class="event-log-tools"><span>${briefingPrefs.ack.length} / ${b?.entries.length??0} acknowledged</span><label><input type="checkbox" id="briefContext" ${$('context').checked?'checked':''}> GM mechanical context</label><button id="briefEvents">Phase events</button></div>`+
 (primary.length?'<h3 class="brief-heading">Suggested read-aloud</h3>'+primary.map(e=>briefCard(e,true)).join(''):'<p class="empty">No new narration-worthy developments were recorded. Review phase events for mechanical details.</p>')+
 (extras.length?'<h3 class="brief-heading">Additional eligible descriptions</h3>'+extras.map(e=>briefCard(e,true)).join(''):'')+
 '<div class="dialog-actions"><button id="closeBrief" class="primary">Return to battlefield</button></div>');
 $('briefContext').onchange=()=>{$('context').checked=$('briefContext').checked;render();showBrief();};
 $('briefEvents').onclick=()=>showLog(p.phase);
 $('closeBrief').onclick=()=>$('modal').close();$('modalBody').scrollTop=scroll;
}
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));const unit=id=>units.find(u=>u.id===id), orderFor=id=>orders.find(o=>o.state==='active'&&o.ids.includes(id)), sectorOf=u=>positions.find(p=>p.id===u.loc)?.sectorId; const status=s=>$('status').textContent=s;
function unitHTML(u){let o=orderFor(u.id);return `<button class="unit ${u.f==='host'?'h':'c'} ${selected.has(u.id)?'selected':''}" data-unit="${u.id}" aria-pressed="${selected.has(u.id)}" ${u.coh<=0&&u.typeId!=='shroud-ballista'?'disabled':''} title="${esc(u.type+' · '+u.loc+' · Base CP: '+(u.baseCP??'TBD')+' · Nominal size: '+(u.nominalSize??'Unspecified')+' · '+(o?.type||'Unassigned'))}"><span class="mark">${selected.has(u.id)?'■':'□'}</span><span><b>${u.id} · ${esc(u.type)}</b><small>${esc(o?o.type+' · '+o.state:'Unassigned')}${u.heroSuspended?' · HERO-ENGAGED':''}${u.heroCPReductionPercent?' · HERO CP −'+u.heroCPReductionPercent+'%':''}${u.pendingHeroCohesion!==undefined?' · queued '+u.pendingHeroCohesion+'%':''}${u.typeId==='shroud-ballista'?(u.coh===0?' · Disabled':''):u.coh<=S.breakThreshold?' · Broken':''} · ${u.flightState?esc(u.flightState==='flying'?'Flying':'Grounded')+' · ':''} ${u.conditionMode==='gm-only'?'Equipment condition · 5 engines':'Base CP '+(u.baseCP??'TBD')}</small></span><span class="cohesion ${u.coh<=S.breakThreshold?'broken':''}">${u.coh}%<span class="bar"><i style="width:${u.coh}%"></i></span></span></button>`}
function group(key,title,sub,body){return `<details data-key="${key}" ${expanded.has(key)?'open':''}><summary>${esc(title)}<span class="muted">${esc(sub)}</span></summary><div class="contents">${body}</div></details>`}
function poolHTML(f){let loc=f==='host'?'HN':'DB', list=units.filter(u=>u.f===f&&u.loc===loc&&(u.coh>0||u.typeId==='shroud-ballista')), types=[...new Set(list.map(u=>u.type))];let assigned=list.filter(u=>orderFor(u.id)).length;return `<p class="muted">${list.length-assigned} available · ${assigned} assigned at reserve</p>`+types.map(t=>{let us=list.filter(u=>u.type===t), avail=us.filter(u=>!orderFor(u.id)).length;return group('pool:'+f+':'+t,t,`${avail} / ${us.length} free`,`<button class="group-all" data-group="${us.map(u=>u.id).join(',')}">Select group</button>`+us.map(unitHTML).join(''))}).join('')+transitHTML(f)}
function transitHTML(f){
 const pending=S.pendingOrders??[];
 const travelers=units.filter(u=>u.f===f&&u.loc.startsWith('EN_ROUTE:')&&u.coh>0);
 return `<div class="transit"><h3>In transit · ${travelers.length}</h3>${travelers.map(u=>{const p=pending.find(p=>p.unitId===u.id);return unitHTML(u)+`<small>${esc(p?.from??'Unknown')} → ${esc(p?.to??'Unknown')} · Arrival phase ${esc(p?.arrivalPhase??'pending')}</small>`}).join('')||'<p class="empty">No companies in transit.</p>'}</div>`;
}
function ordersHTML(f){return orders.filter(o=>o.f===f).map(o=>`<button class="order" data-order="${o.id}"><span class="state ${o.reason?'blocked':o.state.toLowerCase()}">${esc(o.state)}${o.reason?' · blocked':''}</span><b>${esc(o.type)} · ${esc(o.target)}</b><small>${esc(o.ids.join(', '))}</small>${o.formation?'<small>'+Object.keys(o.allocations).length+' / '+o.ids.length+' slots reserved</small>':''}${o.reason?`<small>${esc(o.reason)}</small>`:''}</button>`).join('')||'<p class="empty">No assignments.</p>'}
const readConditions=()=>Object.fromEntries(S.sectors.map(s=>[s.id,[s.condition===6?'Secure':s.condition===0?'Overrun':s.condition===null?'Unrated':'Condition',s.condition,s.total?`${s.held}/${s.total} held`:'Reserve',s.condition===6?'#94c6a4':'#d3b67c']]));
let cond=readConditions();
function blessingHTML(id){const b=S.thuribleBlessings?.find(x=>x.sectorId===id);return b?'<div class="notice"><b>Thurible blessing · Host CP +'+Math.round((b.multiplier-1)*100)+'%</b><small> · '+esc(b.sourceIds.join(', '))+'</small></div>':''}
function dawnstoneHTML(){
 const d=S.dawnstone;if(!d)return '';
 const label=d.outcome?(d.outcome.winner==='coalition'?'COALITION VICTORY · Golden Barrier awakened':'HOST VICTORY · '+d.outcome.reason):'Dawnstone · awaiting first light';
 const actions=d.outcome?'':'<div class="dialog-actions"><button data-objective="sunrise">Declare first light</button><button data-objective="base-disabled">GM: Base disabled</button><button data-objective="network-disrupted">GM: Network disrupted</button></div>';
 const readout=d.outcome?'<p>'+esc(d.outcome.winner==='coalition'?'First sunlight touches the Dawnstone. Golden radiance spreads across its inscriptions and the Wall of Light awakens.':'The Dawnstone can no longer fulfill its purpose. The promised protection cannot rise.')+'</p>':'';
 return '<div class="notice"><b>'+esc(label)+'</b><p>Local wards profaned: '+d.wardProfanedIds.length+' / 5 · Base: '+(d.baseDisabled?'Disabled':d.baseDamaged?'Damaged':'Intact')+' · Network: '+(d.networkDisrupted?'Disrupted':'Intact')+'</p><p>Demolition: '+(d.demolition?.progress??0)+' / '+(d.baseDemolitionPhases??'GM')+' consecutive phases'+(d.demolition?' · '+esc(d.demolition.unitId):'')+'</p><p>Corruption: '+(d.corruption?.progress??0)+' / '+d.corruptionPhases+' phases'+(d.corruption?' · '+esc(d.corruption.positionId):'')+'</p>'+readout+actions+'</div>';
}
function objectiveControl(operation){
 if(busy||S.dawnstone?.outcome)return;
 const label=operation==='sunrise'?'Declare first light':operation==='base-disabled'?'Adjudicate Dawnstone base disabled':'Adjudicate Dawnstone network disrupted';
 modal(label,'<p>This resolves the strategic objective immediately, without advancing the siege phase. Restore a checkpoint to undo.</p><p id="commandError" role="alert"></p><div class="dialog-actions"><button id="confirmObjective" class="primary">Confirm objective outcome</button></div>');
 $('confirmObjective').onclick=()=>submitCommand({action:'dawnstone-control',operation,expectedPhase:S.phase});
}
function gateHTML(){const g=S.gate;return g?'<div class="notice"><b>Gate integrity · '+g.integrity+'% · '+esc(g.condition)+'</b><span class="bar"><i style="width:'+g.integrity+'%"></i></span><small>'+(g.integrity===0?'Breach route open':g.attackerId?'Battering slot: '+esc(g.attackerId):'Battering slot vacant')+'</small></div>':''}
function lightStatus(s){
 const ps=positions.filter(p=>p.sectorId===s&&['outer','inner','single'].includes(p.zone));
 if(!ps.length)return '';
 const n=ps.filter(p=>S.light?.coveredPositionIds.includes(p.id)).length;
 return ' · Light '+(n===ps.length?'Protected':n?'Compromised':'Unlit')+' '+n+'/'+ps.length;
}
function lightControl(id){
 if(busy||S.dawnstone?.outcome)return;
 const p=positions.find(p=>p.id===id);
 const teams=units.filter(u=>u.loc===id&&u.typeId==='brazier-keeper'&&u.coh>0);
 modal('Consecrated light · '+p.label,'<p>Keeper light follows the team. Temporary qualifying magical light is fixed at this position. Both cover adjacent positions on the same line; overlapping effects do not stack.</p><label>Action<select id="lightOperation">'+(teams.length?'<option value="light-brazier">Relight Keeper brazier</option><option value="extinguish-brazier">Extinguish Keeper brazier</option>':'')+'<option value="consecrate">Add qualifying magical light</option><option value="clear-consecration">Remove qualifying magical light</option></select></label><label>Duration (magical light only, phases)<input id="lightDuration" type="number" min="1" max="100" value="1"></label><p id="commandError" role="alert"></p><div class="dialog-actions"><button id="confirmLight" class="primary">Apply light adjustment</button></div>');
 $('confirmLight').onclick=()=>submitCommand({action:'light-control',operation:$('lightOperation').value,positionId:id,duration:Number($('lightDuration').value),expectedPhase:S.phase});
}
function overview(){return sectors.map(s=>{let [label,score,trend,tone]=cond[s];return `<button class="sector-tab ${active===s?'active':''}" data-sector="${s}" style="--tone:${tone}"><b>${names[s]}</b><span class="condition" style="color:${tone}">${label}${score!==null?' · '+score+'/6':''}</span>${score!==null?`<span class="meter">${Array.from({length:6},(_,i)=>`<i class="${i<score?'filled':''}"></i>`).join('')}</span>`:''}<small>${trend}${lightStatus(s)}${S.thuribleBlessings?.some(b=>b.sectorId===s)?' · Host blessed':''}${s==='gatehouse'&&S.gate?' · Gate '+S.gate.integrity+'%':''}${s==='dawnstone'&&S.dawnstone?(S.dawnstone.outcome?' · '+S.dawnstone.outcome.winner.toUpperCase()+' VICTORY':' · Awaiting dawn'):''}</small></button>`}).join('')}
function facts(p){return `${S.light?.braziers.some(b=>b.positionId===p.id)?'<span class="fact" style="color:var(--gold)">Brazier burning</span>':''}${S.light?.consecratedLights.some(b=>b.positionId===p.id)?'<span class="fact">Magical light · through phase '+S.light.consecratedLights.find(b=>b.positionId===p.id).expiresPhase+'</span>':''}${S.light?.coveredPositionIds.includes(p.id)?'<span class="fact" style="color:var(--gold)">Consecrated coverage</span>':''}${(p.boltAnchorBatteryIds??[]).length?'<span class="fact warn">Bolt anchor</span>':''}${S.dawnstone?.wardProfanedIds.includes(p.id)?'<span class="fact warn">Ward profaned</span>':''}${p.positionThreat>0?'<span class="fact warn">Threat '+p.positionThreat+'/4</span>':''}<span class="fact">Owner: ${esc(p.owner??'Unassigned')}</span><span class="fact ${p.contested?'warn':''}">${p.contested?'Contested':'No opposing occupants'}</span><span class="fact">Denial: ${esc(p.effectiveDenial.join(', ')||'None')}</span>${p.controlChallenge?'<span class="fact warn">Control challenge</span>':''}${(p.shroudMarkedUnitIds??[]).length?'<span class="fact warn">Shroud marked · '+esc(p.shroudMarkedUnitIds.join(', '))+'</span>':''}`}
function posHTML(p){let us=units.filter(u=>p.occupantUnitIds.includes(u.id)||(u.typeId==='shroud-ballista'&&u.loc===p.id)),air=units.filter(u=>(p.airborneUnitIds??[]).includes(u.id));return `<div class="position"><div class="position-head"><b>${p.id}</b><small>${esc(p.label)}</small>${['outer','inner','single'].includes(p.zone)?'<button data-light-position="'+esc(p.id)+'">Light</button>':''}</div><div class="facts">${facts(p)}</div><div class="stacks">${['coalition','host'].map(f=>`<div><div class="stack-label">${f}</div>${us.filter(u=>u.f===f).map(unitHTML).join('')||'<p class="empty">Empty</p>'}</div>`).join('')}</div>${air.length?'<div class="air-stack"><div class="stack-label">Airborne · not ground occupants</div>'+air.map(unitHTML).join('')+'</div>':''}</div>`}
function boardHTML(){let tiles=sectors.map(s=>{let us=units.filter(u=>sectorOf(u)===s&&u.coh>0);return `<button class="sector-tile ${s===active?'active':''}" data-sector="${s}"><b>${names[s]}</b><div class="counts"><span class="c">C ${us.filter(u=>u.f==='coalition').length}</span><span class="h">H ${us.filter(u=>u.f==='host').length}</span></div><small>${esc(cond[s][2])} · inspect ▾</small></button>`}).join('');if(!active)return `<div class="sector-grid">${tiles}</div><p class="empty">Select a sector to inspect its positions.</p>`;let ps=positions.filter(p=>p.sectorId===active), zones=[...new Set(ps.map(p=>p.zone))], labels={outer:'Outer wall',inner:'Inner wall',muster:'Muster point',single:'Defensive line',reserve:'Barracks reserve',approach:'Exterior approaches',climbing:'Climbing lanes'};return `<div class="sector-grid">${tiles}</div><div class="detail">${active==='gatehouse'?gateHTML():''}${active==='dawnstone'?dawnstoneHTML():''}${blessingHTML(active)}<div class="detail-title"><div><h2>${names[active]}</h2><small>Position-level occupancy · engine state</small></div><div><small>Last phase · melee CP</small>${sectorCombat(active)}</div></div><div style="padding:0 7px 5px">${zones.map(z=>{let pp=ps.filter(p=>p.zone===z);return group('zone:'+active+':'+z,labels[z]||z,`${pp.length} positions`,pp.map(posHTML).join(''))}).join('')}</div></div>`}
function sectorCombat(s){
 const hits=(S.lastPhase?.melee??[]).filter(m=>m.sectorId===s);
 return hits.length?hits.map(m=>`<p>C ${esc(m.coalitionCP)} / H ${esc(m.hostCP)}</p>`).join(''):'<p>No recorded melee last phase</p>';
}
const categoryLabels={movement:'Movement',combat:'Combat',control:'Control',cohesion:'Cohesion',orders:'Orders',reinforcement:'Replacements',other:'Other'};
function eventHTML(e,{compact=false,details=false}={}){
 const where=e.sectorIds.map(id=>names[id]??id).join(' / ');
 return `<article class="event-row ${e.priority==='attention'?'attention':''}"><div class="event-meta"><span class="event-category">${esc(categoryLabels[e.category]??e.category)}</span>${!compact?`<span>Phase ${esc(e.phase)}</span>`:''}${where?`<span>${esc(where)}</span>`:''}</div><b>${esc(e.title)}</b><p>${esc(e.detail)}</p>${details?`<details><summary>Recorded facts · ${esc(e.source)}</summary><pre>${esc(JSON.stringify(e.facts,null,2))}</pre></details>`:''}</article>`;
}
// Acknowledgments and alternative choices belong to this browser tab, never
// to the authoritative engine or the server's narrative eligibility memory.
function syncBriefingPrefs(){
 const b=S.lastPhase?.briefing,key=b?String(b.sessionId??'session')+':'+b.phase:null;
 if(briefingPrefs.key===key)return;
 briefingPrefs={key,ack:[],variants:{}};
 if(!key)return;
 try{
  const stored=JSON.parse(sessionStorage.getItem('hud-briefing-v1')??'null');
  const valid=new Set(b.entries.map(e=>e.id));
  if(stored?.key===key){
   briefingPrefs.ack=[...new Set((Array.isArray(stored.ack)?stored.ack:[]).filter(id=>valid.has(id)))];
   briefingPrefs.variants=Object.fromEntries(Object.entries(stored.variants??{}).filter(([id,n])=>valid.has(id)&&Number.isInteger(n)&&n>=0));
  }
 }catch{} // browser storage may be unavailable; in-memory workflow still works
}
function persistBriefingPrefs(){try{sessionStorage.setItem('hud-briefing-v1',JSON.stringify(briefingPrefs));}catch{}}
function refreshBriefing(){render();if($('modal').open&&$('modalTitle').textContent.endsWith('· Narrative briefing'))showBrief();}
function briefCard(e,expanded=false){
 const texts=[e.text,...e.alternatives],index=(briefingPrefs.variants[e.id]??0)%texts.length,done=briefingPrefs.ack.includes(e.id);
 return `<article class="brief-card ${done?'acknowledged':''}"><div class="brief-card-head"><label><input type="checkbox" data-brief-ack="${esc(e.id)}" ${done?'checked':''}> <b>${esc(e.sectorLabel)}</b><small> · ${done?'Acknowledged':'Ready to narrate'}</small></label>${expanded&&texts.length>1?`<button type="button" class="brief-alt" data-brief-alt="${esc(e.id)}">Alternative ${index+1}/${texts.length}</button>`:''}</div><p class="brief-text">${esc(texts[index])}</p>${$('context').checked?`<div class="brief-context"><b>GM context</b>${e.gmContext.map(c=>`<p>${esc(c.title)} · ${esc(c.detail)}</p>`).join('')}${e.previousEventIds.length?'<p>Continuity: engagement also recorded last phase.</p>':''}</div>`:''}</article>`;
}
function narrativeHTML(){
 if(!S.lastPhase)return '<p class="empty">Resolve a phase to see the narrative briefing.</p>';
 const p=S.lastPhase,b=p.briefing,primary=(b?.entries??[]).filter(e=>b.primaryIds.includes(e.id));
 const digest=`<div class="phase-digest"><span>${p.movement.length} moved</span><span>${p.cohesion.length} cohesion changes</span><span>${p.blockages.length} blocked</span></div>`;
 return digest+(primary.length?primary.map(e=>briefCard(e)).join(''):'<p class="empty">No new narration-worthy developments. Review phase events for mechanical details.</p>')+
 ((b?.entries.length??0)>primary.length?`<p class="empty">${b.entries.length-primary.length} more descriptions in the expanded briefing.</p>`:'');
}
function render(){$('resolve').disabled=!!S.dawnstone?.outcome;syncBriefingPrefs();$('phase').textContent=String(S.phase).padStart(2,'0');$('phaseBriefStatus').textContent=S.lastPhase?'PHASE '+S.lastPhase.phase+' RESOLVED':'NO RESOLVED PHASE';$('review').disabled=!S.lastPhase;let scrolls=['hostPool','coalitionPool','board','narration'].map(k=>[$(k),$(k).scrollTop]);$('overview').innerHTML=overview();$('hostPool').innerHTML=poolHTML('host');$('coalitionPool').innerHTML=poolHTML('coalition');$('hostOrders').innerHTML=ordersHTML('host');$('coalitionOrders').innerHTML=ordersHTML('coalition');for(let f of ['host','coalition'])$(f+'OrderCount').textContent=orders.filter(o=>o.f===f&&o.state==='active').length;$('board').innerHTML=boardHTML();$('narration').innerHTML=narrativeHTML();$('narrationCount').textContent=S.lastPhase?.briefing?`${briefingPrefs.ack.length}/${S.lastPhase.briefing.entries.length} acknowledged`:'';$('selectionText').textContent=selected.size?`${selected.size} ${unit([...selected][0]).f} companies selected`:'No companies selected';$('issue').disabled=!selected.size;const heroAvailable=selected.size===1&&unit([...selected][0]).canHeroIntervene;$('hero').hidden=!heroAvailable;$('hero').disabled=!heroAvailable;scrolls.forEach(([e,y])=>e.scrollTop=y)}
function select(id,e={}){let u=unit(id);if(!u||u.coh<=0&&u.typeId!=='shroud-ballista')return;if(e.shiftKey&&anchor&&unit(anchor).f===u.f){let scope=e.target?.closest('details')||document, visible=[...scope.querySelectorAll('[data-unit]')].map(b=>b.dataset.unit).filter(x=>unit(x).f===u.f&&unit(x).coh>0);let a=visible.indexOf(anchor),b=visible.indexOf(id);if(a>=0&&b>=0)selected=new Set(visible.slice(Math.min(a,b),Math.max(a,b)+1));else selected=new Set([id]);}else if(e.ctrlKey||e.metaKey){if(selected.size&&unit([...selected][0]).f!==u.f)selected.clear();selected.has(id)?selected.delete(id):selected.add(id)}else selected=new Set([id]);anchor=id;render()}
function modal(title,html){$('modalTitle').textContent=title;$('modalBody').innerHTML=html;if(!$('modal').open)$('modal').showModal()}
function showLog(phase='all',priority='all'){
 const options=(pairs)=>pairs.map(([v,l])=>`<option value="${esc(v)}">${esc(l)}</option>`).join('');
 const phases=Array.from({length:S.phase},(_,i)=>[i+1,'Phase '+(i+1)]).reverse();
 modal('Battlefield event log',`<div class="event-filters"><label>Phase<select id="eventPhase">${options([['all','All phases'],...phases])}</select></label><label>Category<select id="eventCategory">${options([['all','All categories'],...Object.entries(categoryLabels)])}</select></label><label>Sector<select id="eventSector">${options([['all','All sectors'],...Object.entries(names)])}</select></label><label>Priority<select id="eventPriority">${options([['all','All events'],['attention','Requires attention'],['routine','Routine']])}</select></label><label class="event-search">Search<input id="logFilter" placeholder="Company, position, event, reason"></label></div><div class="event-log-tools"><span id="eventCount"></span><label><input type="checkbox" id="eventFacts"> Recorded facts</label><button id="rawLog">Raw engine log</button></div><div id="logRows"></div>`);
 $('eventPhase').value=String(phase);$('eventPriority').value=priority;
 function draw(){
  const q=$('logFilter').value.trim().toLowerCase(),p=$('eventPhase').value,c=$('eventCategory').value,s=$('eventSector').value,priority=$('eventPriority').value;
  const matches=logs.filter(e=>(p==='all'||String(e.phase)===p)&&(c==='all'||e.category===c)&&(s==='all'||e.sectorIds.includes(s))&&(priority==='all'||e.priority===priority)&&(!q||JSON.stringify(e).toLowerCase().includes(q)||e.sectorIds.some(id=>(names[id]??'').toLowerCase().includes(q))));
  $('eventCount').textContent=matches.length+' / '+logs.length+' events';
  $('logRows').innerHTML=matches.slice().reverse().map(e=>eventHTML(e,{details:$('eventFacts').checked})).join('')||'<p class="empty">No events match these filters.</p>';
 }
 for(const id of ['eventPhase','eventCategory','eventSector','eventPriority','eventFacts'])$(id).onchange=draw;
 $('logFilter').oninput=draw;$('rawLog').onclick=()=>showRawLog();draw();
}
function showRawLog(){
 modal('Raw engine log',`<div class="event-log-tools"><button id="structuredLog">Back to event log</button><label>Search <input id="rawFilter" placeholder="Raw event text"></label></div><div id="rawRows"></div>`);
 function draw(){const q=$('rawFilter').value.toLowerCase();$('rawRows').innerHTML=S.events.map(e=>JSON.stringify(e)).filter(l=>l.toLowerCase().includes(q)).map(l=>`<div class="log-row">${esc(l)}</div>`).join('')||'<p class="empty">No matching engine events.</p>';}
 $('structuredLog').onclick=()=>showLog();$('rawFilter').oninput=draw;draw();
}
function routes(){modal('Macro route inspection',`<div class="notice">Topology loaded from engine scenario data. Connections do not imply current legality or availability.</div><div class="route-list"><div><h3>Surface</h3>${T.macro.surfaceEdges.map(([a,b])=>`<p>${names[a]} ↔ ${names[b]}</p>`).join('')}</div><div><h3>Tunnels</h3>${T.macro.tunnelSpokes.map(a=>`<p>Deep Barracks ↔ ${names[a]}</p>`).join('')}</div></div>`)}
document.addEventListener('change',e=>{const id=e.target.dataset?.briefAck;if(!id||!S.lastPhase?.briefing?.entries.some(x=>x.id===id))return;
 if(e.target.checked){if(!briefingPrefs.ack.includes(id))briefingPrefs.ack.push(id);}else briefingPrefs.ack=briefingPrefs.ack.filter(x=>x!==id);
 persistBriefingPrefs();refreshBriefing();});
document.addEventListener('click',e=>{const light=e.target.closest('[data-light-position]');if(light){lightControl(light.dataset.lightPosition);return;}const objective=e.target.closest('[data-objective]');if(objective){objectiveControl(objective.dataset.objective);return;}const alt=e.target.closest('[data-brief-alt]');if(alt){const id=alt.dataset.briefAlt,entry=S.lastPhase?.briefing?.entries.find(x=>x.id===id);if(entry){briefingPrefs.variants[id]=((briefingPrefs.variants[id]??0)+1)%(1+entry.alternatives.length);persistBriefingPrefs();refreshBriefing();}return;}let b=e.target.closest('[data-unit],[data-sector],[data-group],[data-order]');if(!b)return;if(b.dataset.unit)select(b.dataset.unit,e);else if(b.dataset.sector){active=b.dataset.sector;let p=positions.find(p=>p.sectorId===active);if(p)expanded.add('zone:'+active+':'+p.zone);render()}else if(b.dataset.group){selected=new Set(b.dataset.group.split(','));anchor=null;render()}else if(b.dataset.order)inspectOrder(b.dataset.order)});
document.addEventListener('contextmenu',e=>{let b=e.target.closest('[data-unit]');if(!b)return;e.preventDefault();if(unit(b.dataset.unit)?.coh<=0&&unit(b.dataset.unit)?.typeId!=='shroud-ballista')return;if(!selected.has(b.dataset.unit))select(b.dataset.unit);issue()});document.addEventListener('toggle',e=>{let k=e.target.dataset?.key;if(k&&e.target.isConnected)e.target.open?expanded.add(k):expanded.delete(k)},true);$('modal').addEventListener('cancel',e=>{if(busy)e.preventDefault()});document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!$('modal').open){selected.clear();anchor=null;render()}});
$('clear').onclick=()=>{selected.clear();anchor=null;render()};$('collapse').onclick=()=>{active=null;render()};$('issue').onclick=issue;$('hero').onclick=()=>issue('hero-intervention');$('closeModal').onclick=()=>$('modal').close();$('context').onchange=render;$('brief').onclick=showBrief;$('log').onclick=()=>showLog();$('routes').onclick=routes;$('resolve').onclick=confirmPhase;$('review').onclick=summary;$('save').onclick=showSaves;$('reset').onclick=()=>{if(!busy)location.reload()};render();status('Authoritative state loaded · live orders enabled');

}catch(e){console.error(e);$("status").textContent="State unavailable: "+e.message+". Launch using npm start; no demo fallback.";$("board").textContent="Could not load authoritative engine state.";}
})();

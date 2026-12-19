(()=>{
'use strict';

/* Shared in-app confirm / alert / prompt + back-gesture registry.
   First definition on a page wins (same guard as skips-app.js). */
if(!window.yardhubConfirm){
window.YARDHUB_WORDING={
 'MODULE_DISABLED':'This part of the app is switched off for this company. Ask your administrator to switch it back on.',
 'MODULE_NOT_LOADED':'That part of the app has not loaded yet. Tap REFRESH and try again.'
};
window.YARDHUB_MODAL_CLOSERS=[];
window.YARDHUB_MODAL_HISTORY={pushed:0,suppress:false,
 push(){if(this.suppress)return;try{history.pushState({yardhubModal:1},'');this.pushed++}catch(e){}},
 back(){if(this.pushed>0){this.pushed--;this.suppress=true;try{history.back()}catch(e){this.suppress=false}}}};
window.addEventListener('popstate',()=>{
 if(window.YARDHUB_MODAL_HISTORY.suppress){window.YARDHUB_MODAL_HISTORY.suppress=false;return}
 const closers=window.YARDHUB_MODAL_CLOSERS;
 for(let i=closers.length-1;i>=0;i--){try{if(closers[i]()){if(window.YARDHUB_MODAL_HISTORY.pushed>0)window.YARDHUB_MODAL_HISTORY.pushed--;return}}catch(e){}}
});
function yardhubConfirmDialog(opts){
 opts=opts||{};
 return new Promise(resolve=>{
  const back=document.createElement('div');back.className='yardhub-confirm-back';
  const box=document.createElement('div');box.className='yardhub-confirm-box';box.setAttribute('role','dialog');box.setAttribute('aria-modal','true');
  const h=document.createElement('h2');h.textContent=opts.title||'Are you sure?';box.appendChild(h);
  if(opts.body){const p=document.createElement('p');p.textContent=opts.body;box.appendChild(p)}
  let input=null;
  if(opts.input||opts.typed){
   const lab=document.createElement('label');lab.className='yardhub-confirm-label';
   lab.textContent=opts.typed?('Type "'+opts.typed+'" exactly to confirm'):(opts.inputLabel||'Type here');
   input=document.createElement('input');input.type='text';input.placeholder=opts.typed?opts.typed:(opts.inputPlaceholder||'');input.value=opts.value||'';input.autocomplete='off';
   lab.appendChild(input);box.appendChild(lab);
  }
  const row=document.createElement('div');row.className='yardhub-confirm-actions';
  const ok=document.createElement('button');ok.type='button';ok.className='yardhub-confirm-btn'+(opts.danger?' yardhub-confirm-danger':' yardhub-confirm-ok');ok.textContent=opts.confirmLabel||'OK';
  if(!opts.hideCancel){
   const cancel=document.createElement('button');cancel.type='button';cancel.className='yardhub-confirm-btn yardhub-confirm-cancel';cancel.textContent=opts.cancelLabel||'CANCEL';
   cancel.onclick=()=>finish(opts.input||opts.typed?null:false);row.appendChild(cancel);
  }
  if(opts.typed){ok.disabled=true;input.addEventListener('input',()=>{ok.disabled=input.value.trim()!==opts.typed})}
  row.appendChild(ok);box.appendChild(row);back.appendChild(box);document.body.appendChild(back);
  let done=false,pushed=false;
  if(window.YARDHUB_MODAL_HISTORY){window.YARDHUB_MODAL_HISTORY.push();pushed=true}
  const closer=()=>{if(back.isConnected){finish(false,true);return true}return false};
  window.YARDHUB_MODAL_CLOSERS.push(closer);
  const finish=(v,viaBack)=>{
   if(done)return;done=true;document.removeEventListener('keydown',onKey,true);back.remove();
   if(pushed&&!viaBack)window.YARDHUB_MODAL_HISTORY.back();
   resolve(v)};
  const onKey=e=>{if(e.key==='Escape'){e.stopPropagation();finish(opts.input||opts.typed?null:false)}};
  document.addEventListener('keydown',onKey,true);
  back.addEventListener('click',e=>{if(e.target===back)finish(opts.input||opts.typed?null:false)});
  ok.onclick=()=>finish(opts.input?input.value:true);
  (opts.danger?row.querySelector('.yardhub-confirm-cancel')||ok:ok).focus();
 });
}
window.yardhubConfirm=function(opts){return yardhubConfirmDialog(opts)};
window.yardhubAlert=function(msg){return yardhubConfirmDialog({title:'Please note',body:String(msg),confirmLabel:'OK',hideCancel:true}).then(()=>{})};
window.yardhubPrompt=function(opts){return yardhubConfirmDialog(Object.assign({input:true},opts))};
window.yardhubTypedConfirm=function(opts){return yardhubConfirmDialog(Object.assign({typed:opts.expected},opts))};
}

// VEHICLE MANAGEMENT — simple vehicle register (WS PILOT / YARDHUB).
// Round 2 (5 Dec 2026 23:44 GMT): top row of 3 tiles OFF ROAD /
// AVAILABLE / ATTENTION (one flex row, no grid); SETTINGS presets for
// BRAND / TYPE / SIZE (user-filled, start empty, mirroring SKIP
// MANAGEMENT settings); add/edit picks Brand/Type/Size from presets,
// Availability is an ON/OFF toggle (ON = on road), Mileage field +
// REGISTER mileage column, Assigned driver from the STAFF database;
// FLEET menu entry — one tile per vehicle, tap for a pop-up with the
// registration details and the on/off-road toggle. Attention = existing
// inspection/document due dates overdue or due within 30 days; check
// names stay free text, no built-in check list.
// Data: bank.vehicles = {vehicles:[], assignments:[], inspections:[],
// mileage:[], presets:{brands:[],types:[],sizes:[]}}. The server
// records who entered each mileage reading and sends a minimal
// id+name driver list to Vehicles viewers only.
const $=id=>document.getElementById(id);
const pad2=n=>String(n).padStart(2,'0');
function todayISO(){const d=new Date();return d.getFullYear()+'-'+pad2(d.getMonth()+1)+'-'+pad2(d.getDate())}
function isDateStr(v){return typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&!isNaN(Date.parse(v+'T00:00:00Z'))}
function fmtDate(v){if(!isDateStr(v))return '—';const d=new Date(v+'T00:00:00Z');return d.toLocaleDateString('en-GB',{day:'2-digit',month:'short',year:'numeric'})}
function esc(value){return String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}
// Rights are decided HERE, from the server-provided session user — NOT
// from the host page's global permission() (bulletin PR #30 lesson).
// The server still enforces every write. A missing Vehicles row is OFF.
function sessionUser(){return window.DowntimeCentral?.session?.user||null}
function isVehiclesRoot(user){
 if(!user||typeof user!=='object')return false;
 if(['DEV','DEV1','ADMIN'].includes(String(user.rootsAuthority||'').toUpperCase()))return true;
 if(String(user.username||'').trim().toUpperCase()==='DEV')return true;
 return ['OWNER','DEVACC'].includes(String(user.tier||'').trim().toUpperCase());
}
function vehiclesRights(){
 const offline=window.YARDHUB_GITHUB_OFFLINE===true;
 const user=sessionUser();
 const perms=user&&typeof user==='object'&&user.yardRolePermissions&&typeof user.yardRolePermissions==='object'
  ?user.yardRolePermissions:{};
 // Vehicles + Drivers rows both feed VEHICLE MANAGEMENT (server resolver
 // merges them; hub tile already does). Merge flags here too, so a
 // Drivers-only role is not dead inside the module it can open.
 const vehicles=perms.Vehicles||{},drivers=perms.Drivers||{};
 const row={view:vehicles.view===true||drivers.view===true,
  enter:vehicles.enter===true||drivers.enter===true,
  edit:vehicles.edit===true||drivers.edit===true,
  manage:vehicles.manage===true||drivers.manage===true};
 const root=isVehiclesRoot(user);
 return {view:root||row.view,add:!offline&&(root||row.enter),
  edit:!offline&&(root||row.edit),manage:!offline&&(root||row.manage),
  root:root,offline:offline};
}
let lastMessage={text:'',error:false};
function message(text,isError){lastMessage={text:text||'',error:!!isError};const node=$('vehiclesMessage');if(!node)return;node.textContent=text||'';node.classList.toggle('error',!!isError);if(window.YardhubApex)window.YardhubApex.mirrorStatus(text,!!isError,node)}
function ensureWorkspace(){let host=$('vehiclesWorkspace');if(host)return host;const parent=document.querySelector('.yard-hub-inner');if(!parent)return null;host=document.createElement('section');host.id='vehiclesWorkspace';host.hidden=true;parent.insertBefore(host,parent.querySelector('.yard-hub-footer'));return host}
function showHome(){const host=$('vehiclesWorkspace');if(host)host.hidden=true;document.querySelectorAll('.yard-hub-inner>.yard-hero,.yard-hub-inner>.yard-modules-heading,.yard-hub-inner>.yard-grid,.yard-hub-inner>footer.yard-hub-footer').forEach(x=>x.hidden=false);window.dispatchEvent(new Event('yard-hub:shown'));window.scrollTo({top:0,behavior:'instant'})}

let data={vehicles:[],assignments:[],inspections:[],mileage:[],presets:{brands:[],types:[],sizes:[]}};
let drivers=[];
let version=0,loaded=false,view='fleet',fleetFilter=null;
const VIEWS=[
 {key:'fleet',label:'FLEET'},
 {key:'register',label:'REGISTER'},
 {key:'assignments',label:'ASSIGNMENTS'},
 {key:'inspections',label:'INSPECTIONS & DOCUMENTATION'},
 {key:'mileage',label:'MILEAGE'}
];
const ATTENTION_DAYS=30;
// MOT (round 3): the MOT date is the date of the MOT. Expiry is that date
// + 1 calendar year (29 Feb rolls to 28 Feb in a non-leap year). A red
// flag shows automatically when today is within 7 days before expiry
// (expiry day itself counts as due) or past expiry, and clears itself as
// soon as a new MOT date is entered. The flag never flips on/off-road.
const MOT_FLAG_DAYS=7;
function motExpiryDate(motDate){
 if(!isDateStr(motDate))return '';
 const d=new Date(motDate+'T00:00:00Z');
 const year=d.getUTCFullYear()+1,month=d.getUTCMonth();
 const lastDay=new Date(Date.UTC(year,month+1,0)).getUTCDate();
 return year+'-'+pad2(month+1)+'-'+pad2(Math.min(d.getUTCDate(),lastDay));
}
function motStatus(vehicle,today){
 const motDate=String(vehicle?.motDate||'');
 if(!isDateStr(motDate))return null;
 const expiry=motExpiryDate(motDate);
 const now=today||todayISO();
 const daysLeft=Math.round((Date.parse(expiry+'T00:00:00Z')-Date.parse(now+'T00:00:00Z'))/86400000);
 if(daysLeft<0)return {kind:'expired',motDate,expiry,daysOverdue:-daysLeft};
 if(daysLeft<=MOT_FLAG_DAYS)return {kind:'due',motDate,expiry,daysLeft};
 return null;
}
function motAttentionList(today){
 return sortedVehicles().filter(v=>motStatus(v,today));
}
function motText(vehicle){
 const motDate=String(vehicle?.motDate||'');
 if(!isDateStr(motDate))return '—';
 return fmtDate(motDate)+' · expires '+fmtDate(motExpiryDate(motDate));
}
function motFlagHtml(vehicle,today){
 const status=motStatus(vehicle,today);
 if(!status)return '';
 if(status.kind==='expired')return '<span class="vehicles-mot-flag">MOT EXPIRED — expired '+esc(fmtDate(status.expiry))+'</span>';
 return '<span class="vehicles-mot-flag">MOT DUE — expires '+esc(fmtDate(status.expiry))+'</span>';
}
function vehicleOnRoad(v){
 if(v&&typeof v.onRoad==='boolean')return v.onRoad;
 return !/off/i.test(String(v?.availability||''));
}
function attentionList(today){
 const base=today||todayISO();
 const limit=new Date(base+'T00:00:00Z');limit.setUTCDate(limit.getUTCDate()+ATTENTION_DAYS);
 const limitStr=limit.toISOString().slice(0,10);
 return data.inspections.filter(r=>isDateStr(r.dueDate)&&r.dueDate<=limitStr)
  .slice().sort((a,b)=>String(a.dueDate).localeCompare(String(b.dueDate)));
}
function topCounts(today){
 return {offRoad:data.vehicles.filter(v=>!vehicleOnRoad(v)).length,
  available:data.vehicles.filter(v=>vehicleOnRoad(v)).length,
  attention:attentionList(today).length+motAttentionList(today).length};
}
function presetList(kind){
 const list=data.presets?.[kind];
 return Array.isArray(list)?list.filter(x=>String(x||'').trim()):[];
}
function driverName(v){return String(v?.assignedDriver||'').trim()||'Unassigned'}
function mileageText(v){
 const n=Number(v?.mileage);
 return Number.isFinite(n)&&String(v?.mileage??'')!==''?n.toLocaleString('en-GB'):'—';
}
function vehicleById(id){return data.vehicles.find(v=>String(v.id)===String(id))||null}
function vehicleLabel(record){
 const vehicle=vehicleById(record.vehicleId);
 if(vehicle)return String(vehicle.brand||'')+' '+String(vehicle.reg||'');
 return String(record.vehicleLabel||'Vehicle removed');
}
function sortedVehicles(){return data.vehicles.slice().sort((a,b)=>String(a.reg||'').localeCompare(String(b.reg||''))||String(a.brand||'').localeCompare(String(b.brand||'')))}
function applyResult(result){
 if(!result||typeof result!=='object')return;
 if(result.vehicleData&&typeof result.vehicleData==='object'){
  data={vehicles:Array.isArray(result.vehicleData.vehicles)?result.vehicleData.vehicles:[],
   assignments:Array.isArray(result.vehicleData.assignments)?result.vehicleData.assignments:[],
   inspections:Array.isArray(result.vehicleData.inspections)?result.vehicleData.inspections:[],
   mileage:Array.isArray(result.vehicleData.mileage)?result.vehicleData.mileage:[],
   presets:result.vehicleData.presets&&typeof result.vehicleData.presets==='object'?result.vehicleData.presets:{brands:[],types:[],sizes:[]}};
 }
 if(parseInt(result.version,10))version=parseInt(result.version,10);
}
function heroHtml(){
 return '<header class="gatelog-hero">'
  +'<div class="gatelog-hero-decor" aria-hidden="true"><div class="gatelog-hero-grid"></div><div class="gatelog-hero-stripe"></div></div>'
  +'<div class="gatelog-hero-top">'
  +'<div class="gatelog-brand"><div class="gatelog-brand-name">WS PILOT</div><div class="gatelog-brand-rule"></div><div class="gatelog-session-label ws-head-person">HUB AUTHENTICATED AS<strong id="vehiclesSessionUser">—</strong></div></div>'
  +'<div class="gatelog-hero-actions">'
  +'<button class="gatelog-hero-icon" id="vehiclesRefresh" type="button" data-yardhub-refresh aria-label="Refresh WS PILOT data" title="Refresh WS PILOT data"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 11a8 8 0 0 0-14.9-3.9M4.5 3.5V7.5h4"/><path d="M4 13a8 8 0 0 0 14.9 3.9M19.5 20.5v-4h-4"/></svg><span class="ws-head-word" aria-hidden="true">REFRESH</span></button>'
  +'<details class="gatelog-main-menu" id="vehiclesMainMenu"><summary class="gatelog-hero-icon gatelog-main-menu-trigger" aria-label="Open VEHICLE MANAGEMENT main menu" title="VEHICLE MANAGEMENT Main Menu"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6h16M4 12h16M4 18h16"/></svg><span class="ws-head-word" aria-hidden="true">MENU</span></summary>'
  +'<nav class="gatelog-main-menu-panel" aria-label="VEHICLE MANAGEMENT Main Menu">'
  +VIEWS.map(v=>'<button type="button" data-vehicles-menu-view="'+v.key+'">'+v.label+'</button>').join('')
  +(vehiclesRights().manage?'<button id="vehiclesMenuSettings" type="button">⚙ &nbsp; SETTINGS</button>':'')
  +'<button id="vehiclesMenuRefresh" type="button">↻ &nbsp; REFRESH</button><button id="vehiclesMenuHome" type="button">⌂ &nbsp; HOME</button></nav></details>'
  +'<button class="gatelog-hero-icon" id="vehiclesHome" type="button" aria-label="Return to WS PILOT" title="Return to WS PILOT"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m3.5 10 8.5-7 8.5 7v10.5h-6v-7h-5v7h-6z"/></svg><span class="ws-head-word" aria-hidden="true">HOME</span></button>'
  +'</div></div>'
  +'<div class="gatelog-hero-title"><h1 style="flex-wrap:wrap;column-gap:.18em;font-size:clamp(40px,11vw,76px)"><span class="gatelog-title-slash">/</span><span class="gatelog-title-main">VEHICLE</span><span class="gatelog-title-light">MANAGEMENT</span></h1><p>VEHICLE REGISTER · ASSIGNMENTS, INSPECTIONS AND MILEAGE</p></div>'
  +'</header>';
}
// Round 3 (6 Dec 2026 20:26 GMT): the round-2 toggle CSS lost the cascade
// inside the modal — `.field label` (0,1,1, index.html line 33) beats
// `.vehicles-toggle` (0,1,0) on display, so the label rendered as a block,
// the track span stayed inline (width/height ignored, no visible track)
// and the 24px knob sat on top of the state text. Every toggle rule below
// is therefore also qualified with `.field` so it wins on specificity,
// not on injection order (`.field input` (0,1,1) only tied the old input
// rule). MOT (round 3): optional MOT date per vehicle (vehicle.motDate);
// expiry is motDate + 1 calendar year; a red MOT DUE / MOT EXPIRED flag
// shows automatically 7 days before expiry or past it. The flag never
// changes on/off-road by itself.
const VEHICLES_CSS='<style id="vehicles-round2-css">'
 +'.gatelog-screen.vehicles-screen .vehicles-top-tiles{display:flex;flex-direction:row;flex-wrap:nowrap;gap:8px;width:100%;min-width:0}'
 +'.gatelog-screen.vehicles-screen .vehicles-top-tiles .gatelog-kpi{flex:1 1 0;min-width:0;min-height:64px}'
 +'.gatelog-screen.vehicles-screen .vehicles-fleet-tile{text-align:left;min-height:96px}'
 +'.vehicles-toggle,.field label.vehicles-toggle{display:flex;align-items:center;gap:12px;min-height:52px;width:100%;box-sizing:border-box;margin:0;padding:0;cursor:pointer;color:#f4f7fa;text-transform:none;letter-spacing:.6px}'
 +'.vehicles-toggle input,.field .vehicles-toggle input{position:absolute;opacity:0;width:1px;height:1px;min-width:0;padding:0;margin:0;border:0}'
 +'.vehicles-toggle-track,.field .vehicles-toggle-track{flex:0 0 58px;width:58px;height:32px;box-sizing:border-box;border-radius:999px;background:#5a2d2d;border:1px solid #8a4a4a;position:relative;transition:background .15s}'
 +'.vehicles-toggle-track::after,.field .vehicles-toggle-track::after{content:"";position:absolute;top:3px;left:3px;width:24px;height:24px;border-radius:50%;background:#f3f6fa;transition:left .15s}'
 +'.vehicles-toggle input:checked + .vehicles-toggle-track,.field .vehicles-toggle input:checked + .vehicles-toggle-track{background:#1e5c38;border-color:#2e8a55}'
 +'.vehicles-toggle input:checked + .vehicles-toggle-track::after,.field .vehicles-toggle input:checked + .vehicles-toggle-track::after{left:29px}'
 +'.vehicles-toggle input:focus-visible + .vehicles-toggle-track,.field .vehicles-toggle input:focus-visible + .vehicles-toggle-track{outline:3px solid #58a9ff;outline-offset:2px}'
 +'.vehicles-toggle input:disabled + .vehicles-toggle-track,.field .vehicles-toggle input:disabled + .vehicles-toggle-track{opacity:.55}'
 +'.vehicles-toggle-state,.field .vehicles-toggle-state{flex:1 1 auto;min-width:0;font-size:14px;font-weight:950;letter-spacing:.6px;color:#f4f7fa;white-space:nowrap}'
 +'.gatelog-screen .vehicles-mot-flag,.gatelog-modal-window .vehicles-mot-flag{display:inline-block;margin-top:6px;padding:4px 8px;border:1px solid #c0503f;border-radius:6px;background:#4a1712;color:#ffb7ad;font-size:11px;font-weight:950;letter-spacing:.5px}'
 +'</style>';
function topTilesHtml(){
 const counts=topCounts();
 const tile=(key,count,label)=>'<button type="button" class="gatelog-kpi" data-vehicles-top="'+key+'" aria-label="'+label+': '+count+'"><strong>'+count+'</strong><span>'+label+'</span></button>';
 return '<div class="gatelog-toolbar"><div class="vehicles-top-tiles">'
  +tile('off',counts.offRoad,'OFF ROAD')
  +tile('on',counts.available,'AVAILABLE')
  +tile('attention',counts.attention,'ATTENTION')
  +'</div></div>';
}
function toggleHtml(id,onRoad,disabled){
 return '<label class="vehicles-toggle" for="'+id+'">'
  +'<input type="checkbox" id="'+id+'" role="switch" aria-label="On road / off road"'+(onRoad?' checked':'')+(disabled?' disabled':'')+'>'
  +'<span class="vehicles-toggle-track" aria-hidden="true"></span>'
  +'<span class="vehicles-toggle-state" data-toggle-state>'+(onRoad?'ON ROAD':'OFF ROAD')+'</span></label>';
}
function fleetHtml(rights){
 let list=sortedVehicles();
 if(fleetFilter==='on')list=list.filter(v=>vehicleOnRoad(v));
 if(fleetFilter==='off')list=list.filter(v=>!vehicleOnRoad(v));
 const filterNote=fleetFilter?'<div class="gatelog-message" role="status">Showing '+(fleetFilter==='on'?'AVAILABLE':'OFF ROAD')+' vehicles only. <button type="button" class="gatelog-action" id="vehiclesFleetShowAll" style="min-height:44px">SHOW ALL</button></div>':'';
 if(!list.length)return filterNote+'<div class="gatelog-empty" role="status">'+(data.vehicles.length?'No vehicles in this list.':'No vehicles yet. Add one in REGISTER.')+'</div>';
 return filterNote+'<div class="gatelog-kpis" style="grid-template-columns:repeat(auto-fit,minmax(160px,1fr));flex:1 1 100%">'
  +list.map(v=>{
   const detail=[v.brand,v.type,v.size].filter(x=>String(x||'').trim()).join(' · ');
   return '<button type="button" class="gatelog-kpi vehicles-fleet-tile" data-vehicle-open="'+esc(v.id)+'" aria-label="Open '+esc(v.reg)+'">'
    +'<strong style="overflow-wrap:anywhere">'+esc(v.reg)+'</strong>'
    +'<span>'+esc(detail||'—')+'</span>'
    +'<span>Driver: '+esc(driverName(v))+' · Mileage: '+esc(mileageText(v))+'</span>'
    +'<span>MOT: '+esc(motText(v))+'</span>'
    +motFlagHtml(v)
    +'<span>'+(vehicleOnRoad(v)?'● ON ROAD':'● OFF ROAD')+'</span></button>';
  }).join('')+'</div>';
}
function openVehicleDetail(vehicle){
 if(!vehicle)return;
 const rights=vehiclesRights();
 const canToggle=rights.edit||rights.manage;
 ensureModal();
 $('vehiclesModalTitle').textContent=String(vehicle.reg||'VEHICLE');
 const lines=[
  ['Brand',vehicle.brand],['Reg',vehicle.reg],['Type',vehicle.type],
  ['Size (GVW)',vehicle.size],['Assigned driver',driverName(vehicle)],
  ['Mileage',mileageText(vehicle)],['MOT',motText(vehicle)]
 ];
 $('vehiclesModalBody').innerHTML='<div id="vehiclesFormMessage" class="gatelog-message" role="status"></div>'
  +lines.map(([label,value])=>'<div class="field"><label>'+esc(label)+'</label><div>'+esc(String(value??'').trim()||'—')+'</div></div>').join('')
  +(motFlagHtml(vehicle)?'<div>'+motFlagHtml(vehicle)+'</div>':'')
  +'<div class="field"><label>Availability</label>'+toggleHtml('vehiclesDetailToggle',vehicleOnRoad(vehicle),!canToggle)
  +(canToggle?'':'<small class="gatelog-muted">Only EDIT or MANAGE can change this.</small>')+'</div>'
  +'<div class="gatelog-form-actions"><button type="button" class="gatelog-action" id="vehiclesDetailClose" style="min-height:48px;width:100%">CLOSE</button></div>';
 showModal();
 $('vehiclesDetailClose').onclick=closeModal;
 const toggle=$('vehiclesDetailToggle');
 if(toggle&&canToggle)toggle.onchange=async()=>{
  const wanted=toggle.checked;
  toggle.disabled=true;
  try{
   const result=await window.DowntimeCentral.vehicleSetOnRoad(vehicle.id,wanted,version);
   applyResult(result);render();
   const fresh=vehicleById(vehicle.id);
   if(fresh)openVehicleDetail(fresh);
   message(wanted?'Vehicle is ON ROAD — available.':'Vehicle is OFF ROAD — not available.');
  }catch(error){
   toggle.checked=!wanted;toggle.disabled=false;
   const msg=$('vehiclesFormMessage');
   if(msg){msg.textContent=error.message||'Could not be saved.';msg.classList.add('error')}
  }
 };
}
function openAttention(){
 const list=attentionList();
 const motList=motAttentionList();
 const today=todayISO();
 ensureModal();
 $('vehiclesModalTitle').textContent='ATTENTION';
 $('vehiclesModalBody').innerHTML=((motList.length||list.length)
  ?(motList.length
    ?'<div class="gatelog-list">'+motList.map(v=>{
       const status=motStatus(v,today);
       return '<article class="gatelog-row"><div><strong>'+esc(String(v.brand||'')+' '+String(v.reg||''))+'</strong>'
        +'<small>MOT '+fmtDate(status.motDate)+' · expires '+fmtDate(status.expiry)+'</small>'
        +motFlagHtml(v,today)+'</div></article>';
      }).join('')+'</div>'
    :'')
   +(list.length
    ?'<div class="gatelog-list">'+list.map(r=>{
       const overdue=r.dueDate<today;
       return '<article class="gatelog-row"><div><strong>'+esc(r.name)+' · '+esc(vehicleLabel(r))+'</strong>'
        +'<small>Due: '+fmtDate(r.dueDate)+(overdue?' · OVERDUE':'')+'</small>'
        +(r.notes?'<small>'+esc(r.notes)+'</small>':'')+'</div></article>';
      }).join('')+'</div>'
    :'')
  :'<div class="gatelog-empty" role="status">Nothing due in the next '+ATTENTION_DAYS+' days and no MOT due in the next '+MOT_FLAG_DAYS+' days.</div>')
  +'<div class="gatelog-form-actions"><button type="button" class="gatelog-action" id="vehiclesAttentionClose" style="min-height:48px;width:100%">CLOSE</button></div>';
 showModal();
 $('vehiclesAttentionClose').onclick=closeModal;
}
function rowActionsHtml(buttons){
 if(!buttons.length)return '';
 return '<div style="display:grid;gap:7px">'+buttons.join('')+'</div>';
}
function registerHtml(rights){
 const list=sortedVehicles();
 const add=rights.add?'<div class="gatelog-toolbar-actions" style="margin-bottom:12px"><button type="button" class="gatelog-action gatelog-action-primary" id="vehiclesAddVehicle">＋ ADD VEHICLE</button></div>':'';
 if(!list.length)return add+'<div class="gatelog-empty" role="status">No vehicles yet.'+(rights.add?' Tap ＋ ADD VEHICLE to add the first one.':'')+'</div>';
 return add+'<div class="gatelog-list">'+list.map(v=>{
  const detail=[v.type,v.size].filter(x=>String(x||'').trim()).join(' · ');
  const buttons=[];
  if(rights.edit||rights.manage)buttons.push('<button type="button" class="gatelog-action" data-vehicle-edit="'+esc(v.id)+'">EDIT</button>');
  if(rights.manage)buttons.push('<button type="button" class="gatelog-action danger" data-vehicle-delete="'+esc(v.id)+'">DELETE</button>');
  return '<article class="gatelog-row"><div><strong>'+esc(v.brand)+' · '+esc(v.reg)+'</strong>'
   +(detail?'<small>'+esc(detail)+'</small>':'')
   +'<small>Assigned driver: '+esc(driverName(v))+' · '+(vehicleOnRoad(v)?'ON ROAD':'OFF ROAD')+'</small>'
   +'<small>MILEAGE: '+esc(mileageText(v))+'</small>'
   +'<small>MOT: '+esc(motText(v))+'</small>'
   +motFlagHtml(v)+'</div>'
   +rowActionsHtml(buttons)+'</article>';
 }).join('')+'</div>';
}
function recordSectionHtml(rights,kind){
 const config={
  assignments:{addLabel:'＋ ADD ASSIGNMENT',addId:'vehiclesAddAssignment',empty:'No assignments yet.',list:data.assignments.slice().sort((a,b)=>String(b.date||'').localeCompare(String(a.date||'')))},
  inspections:{addLabel:'＋ ADD INSPECTION / DOCUMENT',addId:'vehiclesAddInspection',empty:'No inspections or documents yet.',list:data.inspections.slice().sort((a,b)=>String(a.dueDate||'9999').localeCompare(String(b.dueDate||'9999'))||String(b.date||'').localeCompare(String(a.date||'')))},
  mileage:{addLabel:'＋ ADD MILEAGE',addId:'vehiclesAddMileage',empty:'No mileage readings yet.',list:data.mileage.slice().sort((a,b)=>String(b.weekStarting||'').localeCompare(String(a.weekStarting||'')))}
 }[kind];
 const canAdd=rights.add&&data.vehicles.length>0;
 const add=rights.add?(data.vehicles.length
  ?'<div class="gatelog-toolbar-actions" style="margin-bottom:12px"><button type="button" class="gatelog-action gatelog-action-primary" id="'+config.addId+'">'+config.addLabel+'</button></div>'
  :'<div class="gatelog-message" role="note">Add a vehicle in REGISTER first.</div>'):'';
 if(!config.list.length)return add+'<div class="gatelog-empty" role="status">'+config.empty+'</div>';
 return add+'<div class="gatelog-list">'+config.list.map(r=>{
  let title='',lines=[];
  if(kind==='assignments'){title=esc(r.driver)+' · '+esc(vehicleLabel(r));lines=['Date: '+fmtDate(r.date)];if(r.notes)lines.push(esc(r.notes));}
  if(kind==='inspections'){title=esc(r.name)+' · '+esc(vehicleLabel(r));lines=['Date: '+fmtDate(r.date)+' · Due: '+fmtDate(r.dueDate)];if(r.notes)lines.push(esc(r.notes));}
  if(kind==='mileage'){title=esc(vehicleLabel(r))+' · '+esc(Number(r.mileage).toLocaleString('en-GB'));lines=['Driver: '+esc(r.driver)+' · Week starting: '+fmtDate(r.weekStarting),'Entered by: '+esc(r.enteredByName||r.enteredBy||'—')];}
  const buttons=rights.manage?['<button type="button" class="gatelog-action danger" data-vehicle-record-delete="'+kind+':'+esc(r.id)+'">DELETE</button>']:[];
  return '<article class="gatelog-row"><div><strong>'+title+'</strong>'
   +lines.map(line=>'<small>'+line+'</small>').join('')+'</div>'
   +rowActionsHtml(buttons)+'</article>';
 }).join('')+'</div>';
}
function render(){
 const host=ensureWorkspace();if(!host)return;
 const rights=vehiclesRights();
 const heading=(VIEWS.find(v=>v.key===view)||VIEWS[0]).label;
 host.innerHTML='<div class="gatelog-screen vehicles-screen">'
  +VEHICLES_CSS
  +heroHtml()
  +(rights.view?topTilesHtml():'')
  +(rights.offline?'<div class="gatelog-message" role="status">You are offline — you can look, but vehicle changes need a connection.</div>':'')
  +'<div id="vehiclesMessage" class="gatelog-message" role="status"></div>'
  +(rights.view
   ?'<section class="gatelog-register"><div class="gatelog-register-heading"><h2>'+heading+'</h2><span class="gatelog-muted">'+data.vehicles.length+' vehicle'+(data.vehicles.length===1?'':'s')+'</span></div>'
    +'<div class="gatelog-register-body" style="padding:12px">'
    +(view==='fleet'?fleetHtml(rights)
     :view==='register'?registerHtml(rights)
     :recordSectionHtml(rights,view))
    +'</div></section>'
   :'<div class="gatelog-message" role="note">You do not have VEHICLE MANAGEMENT access for your Worksite Role — ask your manager to set it in Departments.</div>')
  +'</div>';
 if(lastMessage.text){const mn=$('vehiclesMessage');if(mn){mn.textContent=lastMessage.text;mn.classList.toggle('error',lastMessage.error)}}
 $('vehiclesHome').onclick=showHome;
 const menu=$('vehiclesMainMenu');
 const menuRefresh=$('vehiclesMenuRefresh');
 if(menuRefresh)menuRefresh.onclick=()=>{if(menu)menu.open=false;load().catch(e=>message(e.message||'Vehicle Management could not be refreshed.',true))};
 const menuHome=$('vehiclesMenuHome');
 if(menuHome)menuHome.onclick=()=>{if(menu)menu.open=false;showHome()};
 const sessionUserEl=$('vehiclesSessionUser');
 if(sessionUserEl){const s=window.DowntimeCentral?.session;sessionUserEl.textContent=String(s?.user?.displayName||s?.user?.username||s?.username||s?.name||'—').toUpperCase()}
 $('vehiclesRefresh').onclick=()=>{load().catch(e=>message(e.message||'Vehicle Management could not be refreshed.',true))};
 host.querySelectorAll('[data-vehicles-menu-view]').forEach(btn=>{btn.onclick=()=>{view=btn.dataset.vehiclesMenuView;if(view==='fleet')fleetFilter=null;const m=$('vehiclesMainMenu');if(m)m.open=false;render()}});
 const menuSettings=$('vehiclesMenuSettings');
 if(menuSettings)menuSettings.onclick=()=>{const m=$('vehiclesMainMenu');if(m)m.open=false;openSettings()};
 host.querySelectorAll('[data-vehicles-top]').forEach(btn=>{btn.onclick=()=>{
  if(btn.dataset.vehiclesTop==='attention'){openAttention();return}
  view='fleet';fleetFilter=btn.dataset.vehiclesTop;render();
 }});
 const showAll=$('vehiclesFleetShowAll');
 if(showAll)showAll.onclick=()=>{fleetFilter=null;render()};
 host.querySelectorAll('[data-vehicle-open]').forEach(btn=>{btn.onclick=()=>openVehicleDetail(vehicleById(btn.dataset.vehicleOpen))});
 const addVehicle=$('vehiclesAddVehicle');if(addVehicle)addVehicle.onclick=()=>openVehicleForm(null);
 const addAssignment=$('vehiclesAddAssignment');if(addAssignment)addAssignment.onclick=()=>openRecordForm('assignments');
 const addInspection=$('vehiclesAddInspection');if(addInspection)addInspection.onclick=()=>openRecordForm('inspections');
 const addMileage=$('vehiclesAddMileage');if(addMileage)addMileage.onclick=()=>openRecordForm('mileage');
 host.querySelectorAll('[data-vehicle-edit]').forEach(btn=>{btn.onclick=()=>openVehicleForm(vehicleById(btn.dataset.vehicleEdit))});
 host.querySelectorAll('[data-vehicle-delete]').forEach(btn=>{btn.onclick=()=>deleteVehicle(btn)});
 host.querySelectorAll('[data-vehicle-record-delete]').forEach(btn=>{btn.onclick=()=>deleteRecord(btn)});
}
// ---- Pop-up form (one shared modal, gatelog-modal pattern) ----
let modalHistoryPushed=false;
function ensureModal(){
 let modal=$('vehiclesModal');if(modal)return modal;
 modal=document.createElement('div');
 modal.className='gatelog-modal yardhub-modal-shell';
 modal.id='vehiclesModal';modal.hidden=true;
 modal.setAttribute('role','dialog');modal.setAttribute('aria-modal','true');
 modal.setAttribute('aria-labelledby','vehiclesModalTitle');
 modal.innerHTML='<div class="gatelog-modal-backdrop" data-vehicles-close></div>'
  +'<section class="gatelog-modal-window"><header class="gatelog-modal-head">'
  +'<div><div class="gatelog-eyebrow">WORKSITE PILOT</div><h2 id="vehiclesModalTitle">VEHICLE</h2></div>'
  +'<button class="gatelog-modal-close" data-vehicles-close aria-label="Close">×</button></header>'
  +'<div id="vehiclesModalBody"></div></section>';
 document.body.appendChild(modal);
 modal.querySelectorAll('[data-vehicles-close]').forEach(b=>{b.onclick=()=>closeModal()});
 return modal;
}
function showModal(){
 const modal=ensureModal();
 if(!modalHistoryPushed&&window.YARDHUB_MODAL_HISTORY){window.YARDHUB_MODAL_HISTORY.push();modalHistoryPushed=true}
 document.body.appendChild(modal);modal.hidden=false;
 document.body.classList.add('gatelog-modal-open');
 const first=modal.querySelector('input,select,textarea');if(first)first.focus();
}
function closeModal(){
 const modal=$('vehiclesModal');if(modal)modal.hidden=true;
 document.body.classList.remove('gatelog-modal-open');
 if(modalHistoryPushed){modalHistoryPushed=false;if(window.YARDHUB_MODAL_HISTORY)window.YARDHUB_MODAL_HISTORY.back()}
}
if(window.YARDHUB_MODAL_CLOSERS)window.YARDHUB_MODAL_CLOSERS.push(()=>{
 const modal=$('vehiclesModal');
 if(modal&&!modal.hidden){modal.hidden=true;document.body.classList.remove('gatelog-modal-open');modalHistoryPushed=false;return true}
 return false;
});
document.addEventListener('keydown',e=>{
 if(e.key!=='Escape')return;
 const modal=$('vehiclesModal');
 if(modal&&!modal.hidden){closeModal();e.stopImmediatePropagation()}
});
function fieldHtml(field){
 const id='vehiclesField_'+field.key;
 const required=field.required?'<span class="yardhub-required-tag">REQUIRED</span>':'';
 if(field.type==='note')return '<div class="gatelog-message" role="note">'+esc(field.label)+'</div>';
 if(field.type==='toggle'){
  return '<div class="field"><label>'+esc(field.label)+'</label>'+toggleHtml(id,field.value===true,false)+'</div>';
 }
 let control='';
 if(field.type==='select'){
  control='<select id="'+id+'">'+field.options.map(o=>'<option value="'+esc(o.value)+'"'+(String(o.value)===String(field.value||'')?' selected':'')+'>'+esc(o.label)+'</option>').join('')+'</select>';
 }else if(field.type==='textarea'){
  control='<textarea id="'+id+'" rows="3" maxlength="'+(field.maxlength||300)+'">'+esc(field.value||'')+'</textarea>';
 }else{
  control='<input id="'+id+'" type="'+(field.type||'text')+'"'
   +(field.inputmode?' inputmode="'+field.inputmode+'"':'')
   +(field.maxlength?' maxlength="'+field.maxlength+'"':'')
   +' value="'+esc(field.value??'')+'">';
 }
 return '<div class="field"><label for="'+id+'">'+esc(field.label)+required+'</label>'+control+'</div>';
}
function openForm(title,fields,saveLabel,onSave){
 ensureModal();
 $('vehiclesModalTitle').textContent=title;
 const body=$('vehiclesModalBody');
 body.innerHTML='<div id="vehiclesFormMessage" class="gatelog-message" role="status"></div>'
  +fields.map(fieldHtml).join('')
  +'<div class="gatelog-form-actions" style="display:grid;grid-template-columns:1fr 1fr;gap:9px">'
  +'<button type="button" class="gatelog-action" id="vehiclesFormCancel" style="min-height:48px">CANCEL</button>'
  +'<button type="button" class="gatelog-action gatelog-action-primary" id="vehiclesFormSave" style="min-height:48px">'+esc(saveLabel)+'</button></div>';
 showModal();
 body.querySelectorAll('.vehicles-toggle input').forEach(input=>{
  input.onchange=()=>{
   const state=input.closest('.vehicles-toggle')?.querySelector('[data-toggle-state]');
   if(state)state.textContent=input.checked?'ON ROAD':'OFF ROAD';
  };
 });
 $('vehiclesFormCancel').onclick=closeModal;
 $('vehiclesFormSave').onclick=async()=>{
  const values={};
  for(const field of fields){
   const node=$('vehiclesField_'+field.key);
   values[field.key]=field.type==='toggle'?(node?node.checked:false):(node?node.value.trim():'');
   if(field.required&&!values[field.key]){
    const msg=$('vehiclesFormMessage');msg.textContent=field.label+' is required.';msg.classList.add('error');
    if(node)node.focus();return;
   }
  }
  const saveBtn=$('vehiclesFormSave');saveBtn.disabled=true;
  try{await onSave(values)}
  catch(error){
   const msg=$('vehiclesFormMessage');
   if(msg){msg.textContent=error.message||'Could not be saved.';msg.classList.add('error')}
   saveBtn.disabled=false;
  }
 };
}
function vehicleOptions(){
 return sortedVehicles().map(v=>({value:v.id,label:String(v.brand||'')+' · '+String(v.reg||'')}));
}
function presetOptions(kind,current,emptyLabel){
 const list=presetList(kind);
 const options=[];
 if(emptyLabel!==null)options.push({value:'',label:emptyLabel});
 list.forEach(value=>options.push({value,label:value}));
 const cur=String(current||'').trim();
 if(cur&&!list.includes(cur))options.push({value:cur,label:cur+' (current)'});
 return options;
}
function openVehicleForm(vehicle){
 const editing=!!vehicle;
 const fields=[];
 const brandPresets=presetList('brands'),typePresets=presetList('types'),sizePresets=presetList('sizes');
 if(!brandPresets.length&&!String(vehicle?.brand||'').trim())fields.push({key:'brandNote',type:'note',label:'No brands set yet — add them in MENU → SETTINGS first.'});
 fields.push({key:'brand',label:'Brand',type:'select',required:true,options:presetOptions('brands',vehicle?.brand,'SELECT BRAND'),value:vehicle?.brand||''});
 fields.push({key:'reg',label:'Reg',required:true,maxlength:20,value:vehicle?.reg||''});
 if(!typePresets.length&&!String(vehicle?.type||'').trim())fields.push({key:'typeNote',type:'note',label:'No types set yet — add them in MENU → SETTINGS.'});
 fields.push({key:'type',label:'Type',type:'select',options:presetOptions('types',vehicle?.type,'Not set'),value:vehicle?.type||''});
 if(!sizePresets.length&&!String(vehicle?.size||'').trim())fields.push({key:'sizeNote',type:'note',label:'No sizes set yet — add them in MENU → SETTINGS.'});
 fields.push({key:'size',label:'Size (GVW)',type:'select',options:presetOptions('sizes',vehicle?.size,'Not set'),value:vehicle?.size||''});
 const driverOptions=[{value:'',label:'Unassigned'}];
 drivers.forEach(d=>driverOptions.push({value:String(d.id),label:String(d.name)}));
 const currentDriverId=String(vehicle?.assignedDriverStaffId||'');
 const currentDriverName=String(vehicle?.assignedDriver||'').trim();
 let driverValue=currentDriverId;
 if(currentDriverName&&!drivers.some(d=>String(d.id)===currentDriverId||String(d.name)===currentDriverName)){
  driverOptions.push({value:'legacy:'+currentDriverName,label:currentDriverName+' (current)'});
  driverValue='legacy:'+currentDriverName;
 }else if(!currentDriverId&&currentDriverName){
  const match=drivers.find(d=>String(d.name)===currentDriverName);
  if(match)driverValue=String(match.id);
 }
 fields.push({key:'assignedDriverSelect',label:'Assigned driver',type:'select',options:driverOptions,value:driverValue});
 fields.push({key:'mileage',label:'Mileage',type:'number',inputmode:'numeric',value:vehicle?.mileage??''});
 fields.push({key:'motDate',label:'MOT',type:'date',value:vehicle?.motDate||''});
 fields.push({key:'onRoad',label:'Availability',type:'toggle',value:vehicle?vehicleOnRoad(vehicle):true});
 openForm(editing?'EDIT VEHICLE':'ADD VEHICLE',fields,editing?'SAVE VEHICLE':'ADD VEHICLE',async values=>{
  const selected=String(values.assignedDriverSelect||'');
  const payload={
   brand:values.brand,reg:values.reg,type:values.type,size:values.size,
   assignedDriverStaffId:selected&&!selected.startsWith('legacy:')?selected:'',
   assignedDriver:selected.startsWith('legacy:')?selected.slice(7):'',
   mileage:values.mileage===''?null:Number(values.mileage),
   motDate:values.motDate||'',
   onRoad:values.onRoad===true
  };
  const result=editing
   ?await window.DowntimeCentral.vehicleUpdate({vehicleId:vehicle.id,...payload},version)
   :await window.DowntimeCentral.vehicleCreate(payload,version);
  applyResult(result);closeModal();render();
  message(editing?'Vehicle saved.':'Vehicle added.');
 });
}
// ---- SETTINGS: hub + one pop-up per preset, mirroring SKIP MANAGEMENT ----
const PRESET_KINDS={
 brands:{kind:'brand',title:'BRAND',plural:'BRANDS',desc:'Preset vehicle brands',field:'brand',max:80},
 types:{kind:'type',title:'TYPE',plural:'TYPES',desc:'Preset vehicle types',field:'type',max:80},
 sizes:{kind:'size',title:'SIZE',plural:'SIZES',desc:'Preset vehicle sizes (GVW)',field:'size',max:40}
};
function openSettings(){
 const rights=vehiclesRights();
 ensureModal();
 $('vehiclesModalTitle').textContent='VEHICLE MANAGEMENT SETTINGS';
 if(!rights.manage){
  $('vehiclesModalBody').innerHTML='<div class="gatelog-message" role="note">Settings need VEHICLE MANAGEMENT MANAGE.</div>';
  showModal();return;
 }
 const card=(key,accent,icon)=>{const c=PRESET_KINDS[key];
  return '<button type="button" class="settings-card '+accent+'" data-vehicles-settings-open="'+key+'"><span class="settings-card-icon" aria-hidden="true">'+icon+'</span><span class="settings-card-copy"><strong>'+c.plural+'</strong><small>'+c.desc+' · '+presetList(key).length+' set</small><em>VEHICLE MANAGEMENT SETTINGS</em></span><span class="settings-card-arrow">›</span></button>';};
 $('vehiclesModalBody').innerHTML='<div class="settings-card-grid">'
  +card('brands','settings-accent-yellow','B')
  +card('types','settings-accent-cyan','T')
  +card('sizes','settings-accent-violet','S')
  +'</div><p class="gatelog-muted">Each setting opens in its own window. Presets start empty — add your own brands, types and sizes.</p>'
  +'<div class="gatelog-form-actions"><button type="button" class="gatelog-action" id="vehiclesSettingsClose" style="min-height:44px;width:100%">CLOSE SETTINGS</button></div>';
 showModal();
 $('vehiclesModalBody').querySelectorAll('[data-vehicles-settings-open]').forEach(btn=>{
  btn.onclick=()=>openPresetSetting(btn.dataset.vehiclesSettingsOpen);
 });
 $('vehiclesSettingsClose').onclick=closeModal;
}
function openPresetSetting(key){
 const config=PRESET_KINDS[key];if(!config)return;
 const rights=vehiclesRights();
 ensureModal();
 $('vehiclesModalTitle').textContent='VEHICLE MANAGEMENT - '+config.title;
 const list=presetList(key);
 const tiles=list.map(value=>{
  const used=data.vehicles.filter(v=>String(v[config.field]||'')===value).length;
  return '<div class="gatelog-kpi" style="min-height:110px"><strong style="overflow-wrap:anywhere;font-size:20px">'+esc(value)+'</strong><span>used by '+used+' vehicle'+(used===1?'':'s')+'</span>'
   +'<button type="button" class="gatelog-action danger" style="width:100%;min-height:44px;margin-top:12px" data-preset-remove="'+esc(value)+'" aria-label="Remove '+esc(value)+'">REMOVE</button></div>';
 }).join('');
 $('vehiclesModalBody').innerHTML='<div id="vehiclesFormMessage" class="gatelog-message" role="status"></div>'
  +'<div style="display:flex;gap:8px;flex-wrap:wrap"><button type="button" class="gatelog-action" style="flex:1;min-width:140px;min-height:44px" id="vehiclesSettingsBack">‹ BACK TO SETTINGS</button>'
  +'<button type="button" class="gatelog-action" style="flex:1;min-width:140px;min-height:44px" id="vehiclesSettingsClose2">CLOSE SETTINGS</button></div>'
  +'<div class="field"><label for="vehiclesNewPreset">Add a '+config.title.toLowerCase()+'</label>'
  +'<input id="vehiclesNewPreset" maxlength="'+config.max+'" placeholder="'+config.title+' name"></div>'
  +'<button type="button" class="gatelog-action gatelog-action-primary" id="vehiclesAddPreset" style="width:100%;min-height:48px">ADD '+config.title+'</button>'
  +(tiles?'<div class="gatelog-kpis" style="margin-top:12px">'+tiles+'</div>':'<p class="gatelog-muted">No '+config.plural.toLowerCase()+' yet.</p>')
  +'<p class="gatelog-muted">A preset cannot be removed while a vehicle uses it — the server refuses and names the use.</p>';
 showModal();
 $('vehiclesSettingsBack').onclick=openSettings;
 $('vehiclesSettingsClose2').onclick=closeModal;
 const addBtn=$('vehiclesAddPreset');
 addBtn.onclick=async()=>{
  const input=$('vehiclesNewPreset');
  const value=input?input.value.trim():'';
  if(!value){const msg=$('vehiclesFormMessage');msg.textContent=config.title+' name is required.';msg.classList.add('error');if(input)input.focus();return}
  addBtn.disabled=true;
  try{
   const result=await window.DowntimeCentral.vehiclesSettingsAddPreset(config.kind,value,version);
   applyResult(result);openPresetSetting(key);render();message(config.title+' '+value+' added.');
  }catch(error){
   const msg=$('vehiclesFormMessage');
   if(msg){msg.textContent=error.message||'Preset could not be added.';msg.classList.add('error')}
   addBtn.disabled=false;
  }
 };
 $('vehiclesModalBody').querySelectorAll('[data-preset-remove]').forEach(btn=>{
  btn.onclick=async()=>{
   const value=btn.dataset.presetRemove;
   if(!(await window.yardhubConfirm({title:'Remove this preset?',body:'Remove the '+value+' '+config.title.toLowerCase()+' preset? It cannot be used for new vehicles afterwards.',confirmLabel:'REMOVE PRESET',danger:true})))return;
   btn.disabled=true;
   try{
    const result=await window.DowntimeCentral.vehiclesSettingsRemovePreset(config.kind,value,version);
    applyResult(result);openPresetSetting(key);render();message('Preset removed.');
   }catch(error){
    const msg=$('vehiclesFormMessage');
    if(msg){msg.textContent=error.message||'Preset could not be removed.';msg.classList.add('error')}
    btn.disabled=false;
   }
  };
 });
}
function openRecordForm(kind){
 const today=todayISO();
 if(kind==='assignments'){
  openForm('ADD ASSIGNMENT',[
   {key:'vehicleId',label:'Vehicle',type:'select',required:true,options:vehicleOptions()},
   {key:'driver',label:'Driver',required:true,maxlength:80},
   {key:'date',label:'Date',type:'date',required:true,value:today},
   {key:'notes',label:'Notes',type:'textarea',maxlength:300}
  ],'ADD ASSIGNMENT',async values=>{
   const result=await window.DowntimeCentral.vehicleAssignmentCreate(values,version);
   applyResult(result);closeModal();render();message('Assignment added.');
  });
 }else if(kind==='inspections'){
  openForm('ADD INSPECTION / DOCUMENT',[
   {key:'vehicleId',label:'Vehicle',type:'select',required:true,options:vehicleOptions()},
   {key:'name',label:'Inspection / document name',required:true,maxlength:120},
   {key:'date',label:'Date',type:'date'},
   {key:'dueDate',label:'Due date',type:'date'},
   {key:'notes',label:'Notes',type:'textarea',maxlength:300}
  ],'ADD',async values=>{
   const result=await window.DowntimeCentral.vehicleInspectionCreate(values,version);
   applyResult(result);closeModal();render();message('Inspection / document added.');
  });
 }else if(kind==='mileage'){
  openForm('ADD MILEAGE',[
   {key:'vehicleId',label:'Vehicle',type:'select',required:true,options:vehicleOptions()},
   {key:'driver',label:'Driver',required:true,maxlength:80},
   {key:'weekStarting',label:'Week starting',type:'date',required:true,value:today},
   {key:'mileage',label:'Mileage reading',type:'number',inputmode:'numeric',required:true}
  ],'ADD MILEAGE',async values=>{
   const result=await window.DowntimeCentral.vehicleMileageCreate({...values,mileage:Number(values.mileage)},version);
   applyResult(result);closeModal();render();message('Mileage reading added.');
  });
 }
}
async function deleteVehicle(btn){
 const vehicle=vehicleById(btn.dataset.vehicleDelete);if(!vehicle)return;
 if(!(await window.yardhubConfirm({title:'Delete this vehicle?',
  body:'Delete '+String(vehicle.brand||'')+' '+String(vehicle.reg||'')+' permanently? Assignment, inspection and mileage history stays.',
  confirmLabel:'DELETE VEHICLE',danger:true})))return;
 btn.disabled=true;
 try{
  const result=await window.DowntimeCentral.vehicleDelete(vehicle.id,version);
  applyResult(result);render();message('Vehicle deleted.');
 }catch(error){message(error.message||'Vehicle could not be deleted.',true);btn.disabled=false}
}
async function deleteRecord(btn){
 const parts=String(btn.dataset.vehicleRecordDelete||'').split(':');
 const kind=parts[0],recordId=parts.slice(1).join(':');
 const labels={assignments:'assignment',inspections:'inspection / document',mileage:'mileage reading'};
 if(!(await window.yardhubConfirm({title:'Delete this '+(labels[kind]||'record')+'?',
  body:'Delete this '+(labels[kind]||'record')+' permanently? It cannot be got back.',
  confirmLabel:'DELETE',danger:true})))return;
 btn.disabled=true;
 try{
  const call={assignments:window.DowntimeCentral.vehicleAssignmentDelete,
   inspections:window.DowntimeCentral.vehicleInspectionDelete,
   mileage:window.DowntimeCentral.vehicleMileageDelete}[kind];
  const result=await call(recordId,version);
  applyResult(result);render();message('Deleted.');
 }catch(error){message(error.message||'Could not be deleted.',true);btn.disabled=false}
}
async function load(){
 const offline=window.YARDHUB_GITHUB_OFFLINE===true;
 try{
  const result=await window.DowntimeCentral.state();
  const raw=result.payload?.vehicles;
  data={vehicles:Array.isArray(raw?.vehicles)?raw.vehicles:[],
   assignments:Array.isArray(raw?.assignments)?raw.assignments:[],
   inspections:Array.isArray(raw?.inspections)?raw.inspections:[],
   mileage:Array.isArray(raw?.mileage)?raw.mileage:[],
   presets:raw?.presets&&typeof raw.presets==='object'?raw.presets:{brands:[],types:[],sizes:[]}};
  drivers=Array.isArray(result.payload?.vehicleDrivers)?result.payload.vehicleDrivers:[];
  version=parseInt(result.version,10)||version;loaded=true;render();
  if(offline)message('OFFLINE · CACHED DATA · READ ONLY — vehicle changes need a connection.',true);
 }catch(error){message(error.message||'Vehicle Management could not be loaded.',true);render()}
}
function open(){
 const disabled=window.YARDHUB_ACTIVE_COMPANY?.disabledModules;
 if(Array.isArray(disabled)&&disabled.map(v=>String(v).toUpperCase()).includes('VEHICLES')){window.yardhubAlert(window.YARDHUB_WORDING.MODULE_DISABLED);return}
 const hub=$('yardHub');if(!hub||hub.hidden)return;
 const show=()=>{
  ['skipsWorkspace','bookingWorkspace','bulletinWorkspace'].forEach(id=>{const node=$(id);if(node)node.hidden=true});
  ensureWorkspace();
  document.querySelectorAll('.yard-hub-inner>.yard-hero,.yard-hub-inner>.yard-modules-heading,.yard-hub-inner>.yard-grid,.yard-hub-inner>footer.yard-hub-footer').forEach(x=>x.hidden=true);
  $('vehiclesWorkspace').hidden=false;window.scrollTo({top:0,behavior:'instant'});
  return load().catch(e=>message(e.message,true));
 };
 if(typeof window.YARDHUB_OPEN_MODULE==='function')window.YARDHUB_OPEN_MODULE('vehicles',show).catch(()=>{});
 else show();
}
window.VEHICLES={open,showHome,render,load,rights:vehiclesRights,
 onRoad:vehicleOnRoad,attentionList,topCounts,presetOptions,
 motExpiryDate,motStatus,motAttentionList,motText,
 setVersion:v=>{version=parseInt(v,10)||0},
 setTestState:o=>{if(o.data)data=o.data;if(o.drivers)drivers=o.drivers;if(o.version!==undefined)version=parseInt(o.version,10)||0;if(o.view)view=o.view;if(o.fleetFilter!==undefined)fleetFilter=o.fleetFilter}};
})();

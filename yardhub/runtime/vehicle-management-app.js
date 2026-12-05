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
// Exactly what was specified 5 Dec 2026: Brand, Reg, Type (body/equipment
// type), Size (GVW), Assigned driver, Availability, assignments,
// inspections & documentation, and weekly mileage input by individual
// drivers. Type, Size and Availability are free text the user fills in —
// there is no built-in type list, size list or status list. Hero, tiles,
// register and pop-ups reuse the gatelog/bulletin design system; zero
// new CSS classes, zero embedded style blocks.
// Data: bank.vehicles = {vehicles:[], assignments:[], inspections:[],
// mileage:[]}. The server records who entered each mileage reading.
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
 const row=user&&typeof user==='object'&&user.yardRolePermissions&&typeof user.yardRolePermissions==='object'
  ?(user.yardRolePermissions.Vehicles||{}):{};
 const root=isVehiclesRoot(user);
 return {view:root||row.view===true,add:!offline&&(root||row.enter===true),
  edit:!offline&&(root||row.edit===true),manage:!offline&&(root||row.manage===true),
  root:root,offline:offline};
}
let lastMessage={text:'',error:false};
function message(text,isError){lastMessage={text:text||'',error:!!isError};const node=$('vehiclesMessage');if(!node)return;node.textContent=text||'';node.classList.toggle('error',!!isError)}
function ensureWorkspace(){let host=$('vehiclesWorkspace');if(host)return host;const parent=document.querySelector('.yard-hub-inner');if(!parent)return null;host=document.createElement('section');host.id='vehiclesWorkspace';host.hidden=true;parent.insertBefore(host,parent.querySelector('.yard-hub-footer'));return host}
function showHome(){const host=$('vehiclesWorkspace');if(host)host.hidden=true;document.querySelectorAll('.yard-hub-inner>.yard-hero,.yard-hub-inner>.yard-modules-heading,.yard-hub-inner>.yard-grid,.yard-hub-inner>footer.yard-hub-footer').forEach(x=>x.hidden=false);window.dispatchEvent(new Event('yard-hub:shown'));window.scrollTo({top:0,behavior:'instant'})}

let data={vehicles:[],assignments:[],inspections:[],mileage:[]};
let version=0,loaded=false,view='register';
const VIEWS=[
 {key:'register',label:'REGISTER'},
 {key:'availability',label:'AVAILABILITY'},
 {key:'assignments',label:'ASSIGNMENTS'},
 {key:'inspections',label:'INSPECTIONS & DOCUMENTATION'},
 {key:'mileage',label:'MILEAGE'}
];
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
   mileage:Array.isArray(result.vehicleData.mileage)?result.vehicleData.mileage:[]};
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
  +'<nav class="gatelog-main-menu-panel" aria-label="VEHICLE MANAGEMENT Main Menu"><button id="vehiclesMenuRefresh" type="button">↻ &nbsp; REFRESH</button><button id="vehiclesMenuHome" type="button">⌂ &nbsp; HOME</button></nav></details>'
  +'<button class="gatelog-hero-icon" id="vehiclesHome" type="button" aria-label="Return to WS PILOT" title="Return to WS PILOT"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m3.5 10 8.5-7 8.5 7v10.5h-6v-7h-5v7h-6z"/></svg><span class="ws-head-word" aria-hidden="true">HOME</span></button>'
  +'</div></div>'
  +'<div class="gatelog-hero-title"><h1 style="flex-wrap:wrap;column-gap:.18em;font-size:clamp(40px,11vw,76px)"><span class="gatelog-title-slash">/</span><span class="gatelog-title-main">VEHICLE</span><span class="gatelog-title-light">MANAGEMENT</span></h1><p>VEHICLE REGISTER · ASSIGNMENTS, INSPECTIONS AND MILEAGE</p></div>'
  +'</header>';
}
function sectionTilesHtml(){
 const counts={register:data.vehicles.length,
  availability:data.vehicles.filter(v=>String(v.availability||'').trim()).length,
  assignments:data.assignments.length,inspections:data.inspections.length,mileage:data.mileage.length};
 return '<div class="gatelog-toolbar"><div class="gatelog-kpis" style="grid-template-columns:repeat(auto-fit,minmax(118px,1fr));flex:1 1 100%">'
  +VIEWS.map(v=>'<button type="button" class="gatelog-kpi'+(view===v.key?' is-active':'')+'" data-vehicles-view="'+v.key+'" aria-pressed="'+(view===v.key)+'"><strong>'+counts[v.key]+'</strong><span>'+v.label+'</span></button>').join('')
  +'</div></div>';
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
   +'<small>Assigned driver: '+esc(v.assignedDriver||'—')+' · Availability: '+esc(v.availability||'Not set')+'</small></div>'
   +rowActionsHtml(buttons)+'</article>';
 }).join('')+'</div>';
}
function availabilityHtml(rights){
 const list=sortedVehicles();
 if(!list.length)return '<div class="gatelog-empty" role="status">No vehicles yet. Add one in REGISTER first.</div>';
 return '<div class="gatelog-list">'+list.map(v=>{
  const buttons=(rights.edit||rights.manage)?['<button type="button" class="gatelog-action" data-vehicle-edit="'+esc(v.id)+'">EDIT</button>']:[];
  return '<article class="gatelog-row"><div><strong>'+esc(v.brand)+' · '+esc(v.reg)+'</strong>'
   +'<small>Availability: '+esc(v.availability||'Not set')+'</small>'
   +'<small>Assigned driver: '+esc(v.assignedDriver||'—')+'</small></div>'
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
  +heroHtml()
  +(rights.view?sectionTilesHtml():'')
  +(rights.offline?'<div class="gatelog-message" role="status">You are offline — you can look, but vehicle changes need a connection.</div>':'')
  +'<div id="vehiclesMessage" class="gatelog-message" role="status"></div>'
  +(rights.view
   ?'<section class="gatelog-register"><div class="gatelog-register-heading"><h2>'+heading+'</h2><span class="gatelog-muted">'+data.vehicles.length+' vehicle'+(data.vehicles.length===1?'':'s')+'</span></div>'
    +'<div class="gatelog-register-body" style="padding:12px">'
    +(view==='register'?registerHtml(rights)
     :view==='availability'?availabilityHtml(rights)
     :recordSectionHtml(rights,view))
    +'</div></section>'
   :'<div class="gatelog-message" role="note">You do not have VEHICLE MANAGEMENT access for your Worksite Role — ask DEV to set it in ACCESS AND RIGHTS.</div>')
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
 host.querySelectorAll('[data-vehicles-view]').forEach(btn=>{btn.onclick=()=>{view=btn.dataset.vehiclesView;render()}});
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
 $('vehiclesFormCancel').onclick=closeModal;
 $('vehiclesFormSave').onclick=async()=>{
  const values={};
  for(const field of fields){
   const node=$('vehiclesField_'+field.key);
   values[field.key]=node?node.value.trim():'';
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
function openVehicleForm(vehicle){
 const editing=!!vehicle;
 openForm(editing?'EDIT VEHICLE':'ADD VEHICLE',[
  {key:'brand',label:'Brand',required:true,maxlength:80,value:vehicle?.brand||''},
  {key:'reg',label:'Reg',required:true,maxlength:20,value:vehicle?.reg||''},
  {key:'type',label:'Type',maxlength:80,value:vehicle?.type||''},
  {key:'size',label:'Size (GVW)',maxlength:40,value:vehicle?.size||''},
  {key:'assignedDriver',label:'Assigned driver',maxlength:80,value:vehicle?.assignedDriver||''},
  {key:'availability',label:'Availability',maxlength:80,value:vehicle?.availability||''}
 ],editing?'SAVE VEHICLE':'ADD VEHICLE',async values=>{
  const result=editing
   ?await window.DowntimeCentral.vehicleUpdate({vehicleId:vehicle.id,...values},version)
   :await window.DowntimeCentral.vehicleCreate(values,version);
  applyResult(result);closeModal();render();
  message(editing?'Vehicle saved.':'Vehicle added.');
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
   mileage:Array.isArray(raw?.mileage)?raw.mileage:[]};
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
 setVersion:v=>{version=parseInt(v,10)||0},
 setTestState:o=>{if(o.data)data=o.data;if(o.version!==undefined)version=parseInt(o.version,10)||0;if(o.view)view=o.view}};
})();

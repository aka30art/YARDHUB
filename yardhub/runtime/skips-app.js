(()=>{
'use strict';

/* BATCH 2 (H2/H5/H4): shared in-app confirm / alert / prompt + plain-language
   wording map + back-gesture registry. First definition on a page wins. */
if(!window.yardhubConfirm){
window.YARDHUB_WORDING={
 'MODULE_DISABLED':'This part of the app is switched off for this company. Ask your administrator to switch it back on.',
 'MODULE_NOT_LOADED':'That part of the app has not loaded yet. Tap REFRESH and try again.',
 'GATELOG_VIEW':'You can look at GATELOG, but your role does not let you open it. Ask your manager.',
 'TRAFFIC_EDIT_VISIT':'Only a Gateman or Manager can change visits. Ask your manager.',
 'TRAFFIC_MANAGE_DELETE':'Only a Manager can delete visits. Ask your manager.',
 'TRAFFIC_EDIT_DEPART':'Only a Gateman or Manager can mark a vehicle departed. Ask your manager.',
 'BOOKING_INPUT':'Only someone who can book skips can do this. Ask your manager.',
 'SKIPS_MANAGE':'Only a Manager can change skip counts. Ask your manager.',
 'OFFLINE_SAVE':'Not saved — this device is offline. Reconnect, then try again.',
 'ROLE_OFF':'OFF means this person cannot use this part of the app at all.',
 'ROLE_READ':'READ ONLY means this person can look, but cannot change anything.',
 'ROLE_INPUT':'INPUT means this person can add new things, but cannot change or delete what is already there.',
 'ROLE_EDIT':'EDIT means this person can add and change things, but cannot delete them or change who can do what.',
 'ROLE_MANAGE':'MANAGE means this person can do everything in this part of the app, including deleting things and changing who can do what.'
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

// SKIPS — skip inventory counts by size + type (WS PILOT / YARDHUB).
// Count-based model (4 Dec 2026 correction): no individual skip records and
// no per-skip identifiers anywhere in this file. Inventory is counts:
// bank.skips = { inventory: [{type, sizeYards, owned, outOfService}],
// settings: {types: [...], sizes: [...]} }.
// Available for a size+type = owned − outOfService − active bookings.
// Hero, KPI tiles, register and buttons reuse the bulletin hero system —
// zero new CSS classes, zero embedded style blocks.
// This file holds no booking flow: BOOK calls the single shared
// createSkipBooking in booking-app.js (window.BOOKING.openCreate), and
// collect calls window.BOOKING.markCollected. RENTED rows show size + type,
// hire end date and days remaining/overdue ONLY — no customer fields exist
// on the RENTED row shape at all.
const $=id=>document.getElementById(id);
const pad2=n=>String(n).padStart(2,'0');
function todayISO(){const d=new Date();return d.getFullYear()+'-'+pad2(d.getMonth()+1)+'-'+pad2(d.getDate())}
function daysBetween(fromStr,toStr){return Math.round((Date.parse(toStr+'T00:00:00Z')-Date.parse(fromStr+'T00:00:00Z'))/86400000)}
function isDateStr(v){return typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&!isNaN(Date.parse(v+'T00:00:00Z'))}
function fmtDate(v){if(!isDateStr(v))return '—';const d=new Date(v+'T00:00:00Z');return d.toLocaleDateString('en-GB',{day:'2-digit',month:'short'})}
function esc(value){return String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}
// OVERDUE is derived, never stored: ON_HIRE past its hire end date, or
// BOOKED past its delivery date and past its end date. Same rule as the
// server helper and as booking-app.js (reused when it has loaded).
function derivedOverdue(booking,today){
 if(window.BOOKING&&typeof window.BOOKING.derivedOverdue==='function')return window.BOOKING.derivedOverdue(booking,today);
 const status=String(booking?.status||'').toUpperCase();const end=String(booking?.hireEndDate||'');
 if(!isDateStr(end))return {overdue:false,daysOverdue:0};
 const onHire=status==='ON_HIRE';
 const bookedPastDelivery=status==='BOOKED'&&isDateStr(String(booking.deliveryDate||''))&&String(booking.deliveryDate)<=today;
 if(!onHire&&!bookedPastDelivery)return {overdue:false,daysOverdue:0};
 const days=daysBetween(end,today);return days>0?{overdue:true,daysOverdue:days}:{overdue:false,daysOverdue:0};
}
// Rights are decided HERE, from the server-provided session user — NOT from
// the host page's global permission() (bulletin PR #30 lesson: a stale
// cached host page hides rights the server grants). The server still
// enforces every write.
function sessionUser(){return window.DowntimeCentral?.session?.user||null}
function isSkipsRoot(user){
 if(!user||typeof user!=='object')return false;
 if(['DEV','DEV1','ADMIN'].includes(String(user.rootsAuthority||'').toUpperCase()))return true;
 if(String(user.username||'').trim().toUpperCase()==='DEV')return true;
 return ['OWNER','DEVACC'].includes(String(user.tier||'').trim().toUpperCase());
}
function moduleRights(department){
 const offline=window.YARDHUB_GITHUB_OFFLINE===true;
 const user=sessionUser();
 const hasPermissions=user&&typeof user==='object'&&user.yardRolePermissions&&typeof user.yardRolePermissions==='object';
 // Missing Skips/Booking row = OFF — no INPUT default for the new rows.
 const row=hasPermissions?(user.yardRolePermissions[department]||{}):{};
 const root=isSkipsRoot(user);
 return {view:root||row.view===true,add:!offline&&(root||row.enter===true),edit:!offline&&(root||row.edit===true),manage:!offline&&(root||row.manage===true),root:root,offline:offline};
}
function skipsRights(){return moduleRights('Skips')}
function bookingRights(){return moduleRights('Booking')}
function noticeText(){
 const rights=skipsRights(),user=sessionUser();
 const who=String(user?.displayName||user?.username||'DEV');
 if(rights.offline)return 'You are offline — you can look, but bookings and skip changes need a connection.';
 if(rights.root)return 'You are signed in as '+esc(who)+', but this tab could not confirm your SKIP MANAGEMENT rights. Close this tab, open a fresh tab and sign in again.';
 return 'You can read the skip counts. Changing inventory needs SKIP MANAGEMENT MANAGE permission for your Worksite Role — ask your manager to set it in Departments.';
}
let lastSkipsMessage={text:'',error:false};
function message(text,isError){lastSkipsMessage={text:text||'',error:!!isError};const node=$('skipsMessage');if(!node)return;node.textContent=text||'';node.classList.toggle('error',!!isError);const shell=document.querySelector('.gatelog-modal:not([hidden]) .skips-modal-message');if(shell&&text){shell.textContent=text;shell.hidden=false;shell.classList.toggle('error',!!isError);shell.scrollIntoView({block:'nearest'})}else if(window.YardhubApex)window.YardhubApex.mirrorStatus(text,!!isError,node)}
function ensureWorkspace(){let host=$('skipsWorkspace');if(host)return host;const parent=document.querySelector('.yard-hub-inner');if(!parent)return null;host=document.createElement('section');host.id='skipsWorkspace';host.hidden=true;parent.insertBefore(host,parent.querySelector('.yard-hub-footer'));return host}
function showHome(){const host=$('skipsWorkspace');if(host)host.hidden=true;document.querySelectorAll('.yard-hub-inner>.yard-hero,.yard-hub-inner>.yard-modules-heading,.yard-hub-inner>.yard-grid,.yard-hub-inner>footer.yard-hub-footer').forEach(x=>x.hidden=false);window.dispatchEvent(new Event('yard-hub:shown'));window.scrollTo({top:0,behavior:'instant'})}

let inventory=[],settings={types:[],sizes:[]},bookings=[],version=0,loaded=false;
let view='summary',sizeFilter='ALL',typeFilter='ALL',tileFilter='ALL';
let ownedGroup=null;
let collectChoiceId=null; // F-B2: booking id whose DAMAGED / FINE choice is showing.
function activeBookingsFor(sizeYards,type){
 return bookings.filter(b=>(String(b.status)==='BOOKED'||String(b.status)==='ON_HIRE')&&parseInt(b.sizeYards,10)===parseInt(sizeYards,10)&&String(b.type)===String(type));
}
// One group per inventory row: owned, out of service, rented (active
// bookings) and available, all derived — nothing is stored per skip.
function groups(){
 return inventory.map(row=>{
  const owned=parseInt(row.owned,10)||0;
  const outOfService=parseInt(row.outOfService,10)||0;
  const rented=activeBookingsFor(row.sizeYards,row.type).length;
  return {type:String(row.type||''),sizeYards:parseInt(row.sizeYards,10)||0,owned:owned,outOfService:outOfService,rented:rented,available:Math.max(0,owned-outOfService-rented)};
 }).sort((a,b)=>a.sizeYards-b.sizeYards||String(a.type).localeCompare(String(b.type)));
}
function summaryCounts(list,today){
 const c={total:0,available:0,rented:0,overdue:0,outOfService:0};
 (list||groups()).forEach(g=>{c.total+=g.owned;c.available+=g.available;c.rented+=g.rented;c.outOfService+=g.outOfService});
 (bookings||[]).forEach(b=>{if(derivedOverdue(b,today).overdue)c.overdue++});
 return c;
}
// RENTED rows carry size + type + hire end date + days ONLY. This is the
// only shape the RENTED view ever receives — no customer fields exist on it.
function rentedRows(today){
 const rows=[];
 (bookings||[]).filter(b=>String(b.status)==='BOOKED'||String(b.status)==='ON_HIRE').forEach(b=>{
  const d=derivedOverdue(b,today);const end=String(b.hireEndDate||'');
  const left=isDateStr(end)?daysBetween(today,end):null;
  rows.push({bookingId:b.id,sizeYards:parseInt(b.sizeYards,10)||0,type:String(b.type||''),hireEndDate:end,
   daysLabel:d.overdue?d.daysOverdue+' day'+(d.daysOverdue===1?'':'s')+' overdue':(left===null?'Due date not set':left<0?'Due back '+fmtDate(end):left===0?'Due back today':'Due in '+left+' day'+(left===1?'':'s')),
   overdue:d.overdue,daysOverdue:d.daysOverdue});
 });
 rows.sort((a,b)=>{if(a.overdue!==b.overdue)return a.overdue?-1:1;return String(a.hireEndDate||'').localeCompare(String(b.hireEndDate||''))});
 return rows;
}
function filteredGroups(today){
 return groups().filter(g=>{
  if(sizeFilter!=='ALL'&&String(g.sizeYards)!==String(sizeFilter))return false;
  if(typeFilter!=='ALL'&&String(g.type)!==typeFilter)return false;
  if(tileFilter==='AVAILABLE'&&g.available<=0)return false;
  if(tileFilter==='RENTED'&&g.rented<=0)return false;
  if(tileFilter==='OVERDUE'&&!activeBookingsFor(g.sizeYards,g.type).some(b=>derivedOverdue(b,today).overdue))return false;
  return true;
 });
}
// Server action results are FLAT (commitSkipsBookings in central-bank):
// {ok, version, inventory, settings, bookings, customers, ...extra} —
// never nested under result.skips / result.bookings. The only nested shape
// is get-state (payload.skips / payload.bookings), which load() parses
// directly and never passes through here. SKIPS keeps no customer list:
// a SKIPS-only get-state carries no customers at all.
function applyResult(result){
 if(!result||typeof result!=='object')return;
 if(Array.isArray(result.inventory))inventory=result.inventory;
 if(result.settings&&typeof result.settings==='object')settings=result.settings;
 if(Array.isArray(result.bookings))bookings=result.bookings;
 if(parseInt(result.version,10))version=parseInt(result.version,10);
}
function heroHtml(rights){
 return '<header class="gatelog-hero">'
  +'<div class="gatelog-hero-decor" aria-hidden="true"><div class="gatelog-hero-grid"></div><div class="gatelog-hero-stripe"></div></div>'
  +'<div class="gatelog-hero-top">'
  +'<div class="gatelog-brand"><div class="gatelog-brand-name">WS PILOT</div><div class="gatelog-brand-rule"></div><div class="gatelog-session-label ws-head-person">HUB AUTHENTICATED AS<strong id="skipsSessionUser">—</strong></div></div>'
  +'<div class="gatelog-hero-actions">'
  +'<button class="gatelog-hero-icon" id="skipsRefresh" type="button" data-yardhub-refresh aria-label="Refresh WS PILOT data" title="Refresh WS PILOT data"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 11a8 8 0 0 0-14.9-3.9M4.5 3.5V7.5h4"/><path d="M4 13a8 8 0 0 0 14.9 3.9M19.5 20.5v-4h-4"/></svg><span class="ws-head-word" aria-hidden="true">REFRESH</span></button>'
  +'<details class="gatelog-main-menu" id="skipsMainMenu"><summary class="gatelog-hero-icon gatelog-main-menu-trigger" aria-label="Open SKIP MANAGEMENT main menu" title="SKIP MANAGEMENT Main Menu"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6h16M4 12h16M4 18h16"/></svg><span class="ws-head-word" aria-hidden="true">MENU</span></summary>'
  +'<nav class="gatelog-main-menu-panel" aria-label="SKIP MANAGEMENT Main Menu">'+(rights&&rights.manage?'<button id="skipsMenuSettings" type="button">⚙ &nbsp; SETTINGS</button>':'')+'<button id="skipsMenuRefresh" type="button">↻ &nbsp; REFRESH</button><button id="skipsMenuHome" type="button">⌂ &nbsp; HOME</button></nav></details>'
  +'<button class="gatelog-hero-icon" id="skipsHome" type="button" aria-label="Return to WS PILOT" title="Return to WS PILOT"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m3.5 10 8.5-7 8.5 7v10.5h-6v-7h-5v7h-6z"/></svg><span class="ws-head-word" aria-hidden="true">HOME</span></button>'
  +'</div></div>'
  +'<div class="gatelog-hero-title"><h1 style="flex-wrap:wrap;column-gap:.18em;font-size:clamp(40px,11vw,76px)"><span class="gatelog-title-slash">/</span><span class="gatelog-title-main">SKIP</span><span class="gatelog-title-light">MANAGEMENT</span></h1><p>SKIP COUNTS · SIZES, TYPES AND HIRE STATUS</p></div>'
  +'</header>';
}
function render(){
 const host=ensureWorkspace();if(!host)return;
 const rights=skipsRights();const bRights=bookingRights();const today=todayISO();
 const counts=summaryCounts(null,today);
 const list=filteredGroups(today);
 // Round 5 (5 Dec 2026): the OVERDUE tile is gone from the hero —
 // overdue lives in BOOKING. (The red-number helper that lived here
 // went with it; BOOKING keeps its own.)
 host.innerHTML='<div class="gatelog-screen skips-screen">'
  +heroHtml(rights)
  // Round 5 (5 Dec 2026): one row of three tiles — TOTAL, AVAILABLE,
  // RENTED. The OVERDUE tile is gone (overdue lives in BOOKING). The
  // inline 3-column grid wins outright over the shared 2-column rule
  // (.gatelog-kpis in gatelog-app.css); each tile is min-width:0, so
  // three fit a phone width in one row.
  +'<div class="gatelog-toolbar skips-stats"><div class="gatelog-kpis" style="grid-template-columns:repeat(3,minmax(0,1fr))">'
  +'<button type="button" class="gatelog-kpi'+(tileFilter==='ALL'?' is-active':'')+'" data-skips-tile="ALL" aria-pressed="'+(tileFilter==='ALL')+'"><strong>'+counts.total+'</strong><span>TOTAL SKIPS</span></button>'
  +'<button type="button" class="gatelog-kpi'+(tileFilter==='AVAILABLE'?' is-active':'')+'" data-skips-tile="AVAILABLE" aria-pressed="'+(tileFilter==='AVAILABLE')+'"><strong>'+counts.available+'</strong><span>AVAILABLE</span></button>'
  +'<button type="button" class="gatelog-kpi'+(tileFilter==='RENTED'?' is-active':'')+'" data-skips-tile="RENTED" aria-pressed="'+(tileFilter==='RENTED')+'"><strong>'+counts.rented+'</strong><span>RENTED</span></button>'
  +'</div></div>'
  +'<div class="gatelog-toolbar"><span class="gatelog-muted">OUT OF SERVICE: '+counts.outOfService+' unit'+(counts.outOfService===1?'':'s')+'</span></div>'
  +(rights.offline?'<div class="gatelog-message" role="status">You\'re offline — you can look, but bookings and skip changes need a connection.</div>':'')
  +'<div id="skipsMessage" class="gatelog-message" role="status"></div>'
  +(view==='available'?availableHtml(bRights,sizeFilter)
    :view==='rented'?rentedHtml(bRights,today,sizeFilter)
    :summaryHtml(rights,list,counts,today))
  +'</div>';
 if(lastSkipsMessage.text){const mn=$('skipsMessage');if(mn){mn.textContent=lastSkipsMessage.text;mn.classList.toggle('error',lastSkipsMessage.error)}}
 $('skipsHome').onclick=showHome;
 const menu=$('skipsMainMenu');
 const menuSettings=$('skipsMenuSettings');
 if(menuSettings)menuSettings.onclick=()=>{if(menu)menu.open=false;openSettings()};
 const menuRefresh=$('skipsMenuRefresh');
 if(menuRefresh)menuRefresh.onclick=()=>{if(menu)menu.open=false;load().catch(e=>message(e.message||'Skip Management could not be refreshed.',true))};
 const menuHome=$('skipsMenuHome');
 if(menuHome)menuHome.onclick=()=>{if(menu)menu.open=false;showHome()};
 const sessionUserEl=$('skipsSessionUser');
 if(sessionUserEl){const s=window.DowntimeCentral?.session;sessionUserEl.textContent=String(s?.user?.displayName||s?.user?.username||s?.username||s?.name||'—').toUpperCase()}
 $('skipsRefresh').onclick=()=>{load().catch(e=>message(e.message||'Skip Management could not be refreshed.',true))};
 const homeStats=$('skipsHomeStatsBtn');if(homeStats)homeStats.onclick=()=>openSettingsView('statistics');
 host.querySelectorAll('[data-skips-tile]').forEach(tile=>{tile.onclick=()=>{tileFilter=tile.dataset.skipsTile;view='summary';render()}});
 host.querySelectorAll('[data-skips-view]').forEach(btn=>{btn.onclick=()=>{view=btn.dataset.skipsView;render()}});
 host.querySelectorAll('[data-filter-open]').forEach(btn=>{btn.onclick=()=>openFilterPop(btn.dataset.filterOpen)});
 const clearBtn=$('skipsClearFilters');if(clearBtn)clearBtn.onclick=()=>{sizeFilter='ALL';typeFilter='ALL';tileFilter='ALL';render()};
 wireAvailable(bRights);
 wireRented(bRights);
 wireGroupTiles();
}
function summaryHtml(rights,list,counts,today){
 const filtersActive=sizeFilter!=='ALL'||typeFilter!=='ALL'||tileFilter!=='ALL';
 // Search is not applicable to counts: groups are counts by size + type,
 // not individual records, so there is nothing to search.
 // Round 3 (5 Dec 2026): the summary used to show one chip per size and
 // one per type, all at once. Only two filter controls remain — "All
 // sizes" and "All types" — and tapping one opens a pop-up listing the
 // specific sizes/types plus an "All" option (see openFilterPop). Each
 // control shows the current selection: "All sizes" when unfiltered, the
 // chosen size ("2 yard") when filtered, yellow when filtered — the same
 // is-active language the old chips used. Round 5 (5 Dec 2026): the
 // AVAILABLE / RENTED buttons below appear ONLY once a specific SIZE is
 // picked (type alone never shows them), with counts for that size only.
 // The "Clear filters" button stays: it also clears the KPI-tile
 // filter, which the pop-ups do not touch.
 const sizeLabel=sizeFilter==='ALL'?'All sizes':sizeFilter+' yard';
 const typeLabel=typeFilter==='ALL'?'All types':typeFilter;
 return '<section class="gatelog-register"><div class="gatelog-register-heading"><h2>SKIP SUMMARY</h2><span class="gatelog-muted">'+today+' · '+list.length+' group'+(list.length===1?'':'s')+'</span></div>'
  +'<div class="gatelog-register-body">'
  +'<div class="gatelog-toolbar-actions" style="margin-bottom:12px"><button type="button" class="gatelog-action" id="skipsHomeStatsBtn">STATISTICS</button></div>'
  +'<div class="gatelog-filters" role="group" aria-label="Filter skips by size or type"><button type="button" class="gatelog-period-tab'+(sizeFilter!=='ALL'?' is-active':'')+'" data-filter-open="size">'+sizeLabel+'</button><button type="button" class="gatelog-period-tab'+(typeFilter!=='ALL'?' is-active':'')+'" data-filter-open="type">'+typeLabel+'</button></div>'
  +(filtersActive?'<button type="button" id="skipsClearFilters">Clear filters</button>':'')
  +(sizeFilter!=='ALL'?'<div class="gatelog-toolbar-actions skips-main-actions"><button type="button" class="gatelog-action" data-skips-view="available">AVAILABLE ('+summaryCounts(groups().filter(g=>String(g.sizeYards)===String(sizeFilter)),today).available+')</button><button type="button" class="gatelog-action" data-skips-view="rented">RENTED ('+summaryCounts(groups().filter(g=>String(g.sizeYards)===String(sizeFilter)),today).rented+')</button></div>':'')
  +(rights.view?'':'<div class="gatelog-message" role="note">'+noticeText()+'</div>')
  +(rights.manage?'':'<p class="gatelog-muted">Only a Manager can change skip counts — tap a group to see its counts.</p>')
  +'<div class="gatelog-list" id="skipsList">'+(groups().length===0?summaryEmptyHtml(rights):(list.length?list.map(g=>groupRow(g)).join(''):'<div class="gatelog-empty" role="status">No groups match these filters.</div>'))+'</div>'
  +'</div></section>';
}
// Round 5 (5 Dec 2026): when there is no inventory the summary shows
// nothing at all — no dashed box, no ADD INVENTORY ROW button. The
// first row is added only via MENU → SETTINGS → INVENTORY → ADD.
// (The types/sizes guidance stays: without presets there is nothing
// to add a row from.)
function summaryEmptyHtml(rights){
 if(settings.types.length===0||settings.sizes.length===0)return '<div class="gatelog-empty" role="status">No skip types or sizes set yet — add them in MENU → SETTINGS.</div>';
 return '';
}
function groupByKey(type,sizeYards){return groups().find(g=>String(g.type)===String(type)&&parseInt(g.sizeYards,10)===parseInt(sizeYards,10))||null}
// A summary group tile is a button (same article + role=button pattern
// as the BOOKING tiles) ONLY for SKIPS MANAGE — everyone else sees the
// plain row as before, with no affordance and no handler.
function groupRow(g){
 const plain='<article class="gatelog-row skips-row"><div class="gatelog-row-main"><strong>'+g.sizeYards+' yard '+esc(g.type)+'</strong><span>Owned '+g.owned+' · Available '+g.available+' · Rented '+g.rented+' · Out of service '+g.outOfService+'</span></div></article>';
 if(!skipsRights().manage)return plain;
 return '<article class="gatelog-row skips-row" data-group-type="'+esc(g.type)+'" data-group-size="'+g.sizeYards+'" tabindex="0" role="button" aria-label="Edit owned counts for '+g.sizeYards+' yard '+esc(g.type)+'"><div class="gatelog-row-main"><strong>'+g.sizeYards+' yard '+esc(g.type)+'</strong><span>Owned '+g.owned+' · Available '+g.available+' · Rented '+g.rented+' · Out of service '+g.outOfService+' · EDIT OWNED — tap to edit counts</span></div><span class="gatelog-row-chevron" aria-hidden="true">›</span></article>';
}
function wireGroupTiles(){
 document.querySelectorAll('[data-group-type]').forEach(tile=>{
  const open=()=>{const g=groupByKey(tile.dataset.groupType,tile.dataset.groupSize);if(g)openOwned(g)};
  tile.addEventListener('click',open);
  tile.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();open()}});
 });
}
function availableHtml(bRights,sizeFilter){
 const avail=groups().filter(g=>g.available>0&&(sizeFilter==='ALL'||String(g.sizeYards)===String(sizeFilter)));
 return '<section class="gatelog-register"><div class="gatelog-register-heading"><h2>AVAILABLE SKIPS</h2><span class="gatelog-muted">'+avail.reduce((n,g)=>n+g.available,0)+' available</span></div>'
  +'<div class="gatelog-register-body"><div class="gatelog-toolbar-actions"><button type="button" class="gatelog-action" data-skips-view="summary">← SUMMARY</button></div>'
  +(bRights.add?'':'<div class="gatelog-message" role="note">You can view skips but not book them — booking needs BOOKING INPUT permission.</div>')
  +(avail.length?avail.map(g=>'<article class="gatelog-row skips-row"><div class="gatelog-row-main"><strong>'+g.sizeYards+' yard '+esc(g.type)+'</strong><span>'+g.available+' available · Owned '+g.owned+' · Rented '+g.rented+'</span></div><div class="gatelog-row-side">'
   +(bRights.add?'<button type="button" class="gatelog-action gatelog-action-primary" data-skips-book-size="'+g.sizeYards+'" data-skips-book-type="'+esc(g.type)+'">BOOK</button>':'')
   +'</div></article>').join(''):'<div class="gatelog-empty" role="status">'+(settings.types.length===0||settings.sizes.length===0?'No skip types or sizes set yet — add them in MENU → SETTINGS.':'No skips available — everything owned is rented or out of service.')+'</div>')
  +'</div></section>';
}
function rentedHtml(bRights,today,sizeFilter){
 const rows=rentedRows(today).filter(r=>sizeFilter==='ALL'||String(r.sizeYards)===String(sizeFilter));
 return '<section class="gatelog-register"><div class="gatelog-register-heading"><h2>RENTED SKIPS</h2><span class="gatelog-muted">'+rows.length+' out on hire · size + due date only</span></div>'
  +'<div class="gatelog-register-body"><div class="gatelog-toolbar-actions"><button type="button" class="gatelog-action" data-skips-view="summary">← SUMMARY</button></div>'
  +(rows.length?rows.map(r=>'<article class="gatelog-row skips-row"><div class="gatelog-row-main"><strong>'+r.sizeYards+' yard '+esc(r.type)+'</strong><span>Due back '+fmtDate(r.hireEndDate)+' · '+esc(r.daysLabel)+'</span></div><div class="gatelog-row-side">'
   +(bRights.add&&collectChoiceId!==r.bookingId?'<button type="button" class="gatelog-action" data-skips-collect="'+esc(r.bookingId)+'">MARK COLLECTED</button>':'')
   +'</div>'
   +(bRights.add&&collectChoiceId===r.bookingId?'<div style="grid-column:1/-1;display:grid;gap:8px"><p class="gatelog-modal-intro" style="margin:0">How did the skip come back?</p><button type="button" class="gatelog-action" data-skips-collect-damaged="'+esc(r.bookingId)+'">DAMAGED</button><button type="button" class="gatelog-action gatelog-action-primary" data-skips-collect-fine="'+esc(r.bookingId)+'">FINE — BACK TO AVAILABLE</button><button type="button" class="gatelog-action" data-skips-collect-cancel>CANCEL — DO NOT COLLECT</button></div>':'')
   +'</article>').join(''):'<div class="gatelog-empty" role="status">No skips out on hire.</div>')
  +'</div></section>';
}
function wireAvailable(bRights){
 document.querySelectorAll('[data-skips-book-size]').forEach(btn=>{btn.onclick=()=>{
  if(!bRights.add){window.yardhubAlert(window.YARDHUB_WORDING.BOOKING_INPUT);return}
  if(!window.BOOKING||typeof window.BOOKING.openCreate!=='function'){window.yardhubAlert(window.YARDHUB_WORDING.MODULE_NOT_LOADED);return}
  // The shared booking form opens with this size + type pre-filled and locked.
  window.BOOKING.openCreate({sizeYards:parseInt(btn.dataset.skipsBookSize,10),type:btn.dataset.skipsBookType});
 }});
}
function wireRented(bRights){
 // F-B2: MARK COLLECTED opens the labelled DAMAGED / FINE choice in the row — no
 // native confirm. One tap on DAMAGED or FINE does the whole collection.
 document.querySelectorAll('[data-skips-collect]').forEach(btn=>{btn.onclick=()=>{
  collectChoiceId=btn.dataset.skipsCollect;render();
  const first=document.querySelector('[data-skips-collect-damaged]');if(first)first.focus();
 }});
 const runCollect=async(choiceBtn,bookingId,damaged)=>{
  if(!bRights.add){window.yardhubAlert(window.YARDHUB_WORDING.BOOKING_INPUT);return}
  if(!window.BOOKING||typeof window.BOOKING.markCollected!=='function'){window.yardhubAlert(window.YARDHUB_WORDING.MODULE_NOT_LOADED);return}
  collectChoiceId=null;
  choiceBtn.disabled=true;
  try{await window.BOOKING.markCollected(bookingId,damaged);await load();message(damaged?'Skip collected — one more out of service (damaged).':'Skip collected — back to available.')}catch(e){message(e.message||'Skip could not be collected.',true)}finally{choiceBtn.disabled=false}
 };
 document.querySelectorAll('[data-skips-collect-damaged]').forEach(btn=>{btn.onclick=()=>runCollect(btn,btn.dataset.skipsCollectDamaged,true)});
 document.querySelectorAll('[data-skips-collect-fine]').forEach(btn=>{btn.onclick=()=>runCollect(btn,btn.dataset.skipsCollectFine,false)});
 document.querySelectorAll('[data-skips-collect-cancel]').forEach(btn=>{btn.onclick=()=>{collectChoiceId=null;render()}});
}
// ---- SKIPS SETTINGS, round 2 (5 Dec 2026): the PR #44 settings pop-up
// was one long scrolling list (TYPES + SIZES + OWNED COUNTS stacked), and
// the user said that is not what was agreed — owning that miss, this patch
// replaces it. Settings is now a HUB — a small menu of entries — and each
// entry opens its own focused pop-up window, mirroring Downtime's HUB
// GRANULARITY (hub of entries, one focused window per setting). NOTE the
// mechanism differs from Downtime: Downtime's settings are in-page detail
// panels, not pop-ups; this patch uses .gatelog-modal pop-ups because the
// user said "pop-up windows" explicitly twice. If panels are preferred
// instead, say so — the hub entries and per-setting content stay the same,
// only the container changes.
// Hub entries are TYPES, SIZES, INVENTORY and STATISTICS. (Round 6,
// 5 Dec 2026: PAST BOOKINGS was a fifth entry here in round 4 and
// is removed — past bookings are BOOKING-only, reached from the
// BOOKING menu, never from SKIPS settings.)
// INVENTORY (round 4, 5 Dec 2026) is the owned-counts editor as a
// SIZE | TYPE | AMOUNT table with ADD and EDIT at the top — the same
// counts editor the SKIPS summary group tile opens, also reachable from
// the tile ("in settings as well", not instead). Statistics is
// read-only, derived — see statsBodyHtml. All pop-ups reuse the GATELOG
// .gatelog-modal pattern verbatim (gatelog-app.css); the hub cards reuse
// Downtime's .settings-card pattern (index.html inline style, plain class
// selectors, so they render inside a body-level modal too). No new CSS.
// All pop-ups are body-level so they work from either module even when
// the SKIPS workspace is hidden. Body scroll lock reflects whether ANY
// modal is open — never blindly removed while another is open.
const SETTINGS_MODAL_IDS=['skipsSettingsModal','skipsSettingsTypesModal','skipsSettingsSizesModal','skipsSettingsInventoryModal','skipsSettingsStatsModal','skipsOwnedModal'];
function anySkipsModalOpen(){return SETTINGS_MODAL_IDS.some(id=>{const m=$(id);return m&&!m.hidden})}
function syncModalBodyClass(){
 const d=$('bookingDetailModal');
 const st=$('bookingStatusModal');
 const c=$('bookingCreateModal');
 const f=$('skipsFilterModal');
 document.body.classList.toggle('gatelog-modal-open',!!(anySkipsModalOpen()||d||st||c||(f&&!f.hidden)));
}
function ensurePopup(id,title,bodyId){
 let modal=$(id);
 if(modal)return modal;
 modal=document.createElement('div');
 modal.className='gatelog-modal yardhub-modal-shell';
 modal.id=id;
 modal.hidden=true;
 modal.setAttribute('role','dialog');
 modal.setAttribute('aria-modal','true');
 modal.setAttribute('aria-labelledby',id+'Title');
 modal.innerHTML='<div class="gatelog-modal-backdrop" data-popup-close="'+id+'"></div>'
  +'<section class="gatelog-modal-window"><header class="gatelog-modal-head">'
  +'<div><div class="gatelog-eyebrow">WORKSITE PILOT</div><h2 id="'+id+'Title">'+title+'</h2></div>'
  +'<button class="gatelog-modal-close" data-popup-close="'+id+'" aria-label="Close">×</button></header>'
  +'<div class="apex-modal-status skips-modal-message" role="status" hidden></div><div id="'+bodyId+'"></div></section>';
 document.body.appendChild(modal);
 modal.querySelectorAll('[data-popup-close]').forEach(b=>{b.onclick=()=>popupClose(id)});
 return modal;
}
// Closing a per-setting pop-up goes BACK TO the hub (Downtime's ‹ BACK
// pattern); closing the hub, or the owned-counts pop-up, closes outright.
function popupClose(id){
 const modal=$(id);if(modal)modal.hidden=true;
 if(id==='skipsSettingsModal'||id==='skipsOwnedModal'){syncModalBodyClass();return}
 backToSettingsHub();
}
let skipsModalHistoryPushed=false;
function skipsModalHistoryPush(){if(skipsModalHistoryPushed)return;if(SETTINGS_MODAL_IDS.some(id=>{const m=$(id);return m&&!m.hidden}))return;const f=$('skipsFilterModal');if(f&&!f.hidden)return;if(window.YARDHUB_MODAL_HISTORY){window.YARDHUB_MODAL_HISTORY.push();skipsModalHistoryPushed=true}}
function skipsModalHistoryBack(){if(!skipsModalHistoryPushed)return;skipsModalHistoryPushed=false;if(window.YARDHUB_MODAL_HISTORY)window.YARDHUB_MODAL_HISTORY.back()}
function showPopup(id){
 const modal=$(id);if(!modal)return;
 skipsModalHistoryPush();
 document.body.appendChild(modal);
 modal.hidden=false;const _sm=modal.querySelector('.skips-modal-message');if(_sm){_sm.textContent='';_sm.hidden=true}syncModalBodyClass();
 const closeBtn=modal.querySelector('.gatelog-modal-close');
 if(closeBtn)closeBtn.focus();
}
function hideAllSettingsModals(){SETTINGS_MODAL_IDS.forEach(id=>{const m=$(id);if(m)m.hidden=true})}
function wireSettingsBack(){
 document.querySelectorAll('[data-settings-back]').forEach(b=>{b.onclick=()=>backToSettingsHub()});
 // F-B6: CLOSE SETTINGS closes the whole settings stack outright.
 document.querySelectorAll('[data-settings-close]').forEach(b=>{b.onclick=()=>closeSettings()});
}
function backToSettingsHub(){presetAddOpen={types:false,sizes:false};inventoryAddOpen=false;hideAllSettingsModals();renderSettingsHub();showPopup('skipsSettingsModal')}
// ---- Settings hub: TYPES, SIZES, INVENTORY, STATISTICS. (Round 6:
// PAST BOOKINGS removed — BOOKING-only, via the BOOKING menu.)
function settingsHubHtml(rights){
 if(!rights.manage)return '<div class="gatelog-message" role="note">Settings need SKIP MANAGEMENT MANAGE.</div>';
 const card=(key,accent,icon,title,desc)=>'<button type="button" class="settings-card '+accent+'" data-settings-open="'+key+'"><span class="settings-card-icon" aria-hidden="true">'+icon+'</span><span class="settings-card-copy"><strong>'+title+'</strong><small>'+desc+'</small><em>SKIP MANAGEMENT SETTINGS</em></span><span class="settings-card-arrow">›</span></button>';
 // Hub order (round 4, minus PAST BOOKINGS in round 6): TYPES,
 // SIZES, INVENTORY, STATISTICS. Accents repeat — there are only
 // three accent rules (yellow/cyan/violet; green has no rule, see
 // round-2 recon) — so INVENTORY shares cyan with SIZES and
 // STATISTICS takes violet on its own.
 return '<div class="settings-card-grid">'
  +card('types','settings-accent-yellow','T','TYPES','Preset skip types')
  +card('sizes','settings-accent-cyan','yd','SIZES','Preset skip sizes in yards')
  +card('inventory','settings-accent-cyan','▦','INVENTORY','Skip counts by size and type')
  +card('statistics','settings-accent-violet','%','STATISTICS','How many times each size was rented')
  +'</div><p class="gatelog-muted">Each setting opens in its own window. Owned counts also live on the SKIP MANAGEMENT summary — tap a group tile to edit them.</p><p class="gatelog-muted">ESC goes back to settings — CLOSE leaves settings.</p><div class="gatelog-form-actions"><button type="button" class="gatelog-action" style="min-height:44px" data-settings-close>CLOSE SETTINGS</button></div>';
}
function wireSettingsHub(){
 document.querySelectorAll('[data-settings-open]').forEach(btn=>{btn.onclick=()=>{
  openSettingsView(btn.dataset.settingsOpen);
 }});
 document.querySelectorAll('[data-settings-close]').forEach(b=>{b.onclick=()=>closeSettings()});
}
function renderSettingsHub(){
 ensurePopup('skipsSettingsModal','SKIP MANAGEMENT SETTINGS','skipsSettingsBody');
 const body=$('skipsSettingsBody');
 if(body)body.innerHTML=settingsHubHtml(skipsRights());
 wireSettingsHub();
}
async function openSettings(){
 if(!loaded){try{await load()}catch(e){/* load() already reports the failure */}}
 renderSettingsHub();
 showPopup('skipsSettingsModal');
}
function closeSettings(){
 presetAddOpen={types:false,sizes:false};inventoryAddOpen=false;
 hideAllSettingsModals();
 syncModalBodyClass();
 skipsModalHistoryBack();
}
if(window.YARDHUB_MODAL_CLOSERS)window.YARDHUB_MODAL_CLOSERS.push(()=>{const f=$('skipsFilterModal');if(f&&!f.hidden){closeFilterPop();return true}const o=$('skipsOwnedModal');if(o&&!o.hidden){closeOwned();return true}const settingOpen=['skipsSettingsTypesModal','skipsSettingsSizesModal','skipsSettingsInventoryModal','skipsSettingsStatsModal'].find(id=>{const m=$(id);return m&&!m.hidden});if(settingOpen){backToSettingsHub();return true}const h=$('skipsSettingsModal');if(h&&!h.hidden){presetAddOpen={types:false,sizes:false};inventoryAddOpen=false;hideAllSettingsModals();syncModalBodyClass();skipsModalHistoryPushed=false;return true}return false});
// ---- Owned totals per preset, for the settings tiles (round 3, 5 Dec
// 2026): a size tile shows the total OWNED of that size across ALL types;
// a type tile shows the total OWNED of that type across ALL sizes. Owned
// — not available — because the tile answers "how many of these do we
// own": owned includes units currently rented or out of service. Derived
// from the inventory groups, never stored.
function ownedForSize(sizeYards){
 return inventory.reduce((n,r)=>n+(parseInt(r.sizeYards,10)===parseInt(sizeYards,10)?(parseInt(r.owned,10)||0):0),0);
}
function ownedForType(type){
 return inventory.reduce((n,r)=>n+(String(r.type)===String(type)?(parseInt(r.owned,10)||0):0),0);
}
// ---- Per-setting pop-ups. TYPES and SIZES carry the SAME add fields
// and server actions/validation as the old combined pop-up — only the
// container changed. The preset-removal note stays with each list.
// Round 3: each preset is now a clean tile, reusing the BOOKING
// .gatelog-customer-card pattern (name / amount / used-by line / REMOVE
// on the tile — no new CSS, no new look). On a phone the card collapses
// to one column and REMOVE goes full-width underneath (gatelog-app.css
// max-width:520px), so the button stays reachable. The "used by N" line
// and the remove guard are unchanged: used counts inventory rows +
// active bookings, and the server still refuses a removal while any use
// remains.
let presetAddOpen={types:false,sizes:false};
let inventoryAddOpen=false;
function typesBodyHtml(rights){
 if(!rights.manage)return '<div class="gatelog-message" role="note">Settings need SKIP MANAGEMENT MANAGE.</div>';
 const typeTiles=settings.types.map(tp=>{
  const used=inventory.filter(r=>String(r.type)===tp).length+bookings.filter(b=>(String(b.status)==='BOOKED'||String(b.status)==='ON_HIRE')&&String(b.type)===tp).length;
  return '<div class="gatelog-kpi skips-preset-tile" style="min-height:132px"><strong style="overflow-wrap:anywhere">'+esc(tp)+'</strong><span>'+ownedForType(tp)+' owned · used by '+used+'</span><button type="button" class="gatelog-action danger" style="min-height:44px;margin-top:12px;padding:10px 18px" data-preset-remove="type" data-preset-value="'+esc(tp)+'" aria-label="Remove type '+esc(tp)+'">REMOVE</button></div>'}).join('');
 return '<div style="display:flex;gap:8px;flex-wrap:wrap"><button type="button" class="gatelog-action" style="flex:1;min-width:140px;min-height:44px" data-settings-back>‹ BACK TO SETTINGS</button><button type="button" class="gatelog-action" style="flex:1;min-width:140px;min-height:44px" data-settings-close>CLOSE SETTINGS</button></div>'
  +'<button type="button" class="gatelog-action gatelog-action-primary" id="skipsShowAddTypeBtn" style="width:100%;padding:16px 12px;font-size:14px;margin-top:12px">ADD NEW TYPE</button>'
  +(presetAddOpen.types?'<div class="field"><label for="skipsNewType">Add a type</label><input id="skipsNewType" maxlength="30" placeholder="Type name"></div><button type="button" class="gatelog-action" id="skipsAddTypeBtn">ADD TYPE</button>':'')
  +(typeTiles?'<div class="gatelog-kpis" style="margin-top:12px">'+typeTiles+'</div>':'<p class="gatelog-muted">No types yet.</p>')
  +'<p class="gatelog-muted">A preset cannot be removed while any inventory or active booking uses it — the server refuses and names the use.</p>';
}

function sizesBodyHtml(rights){
 if(!rights.manage)return '<div class="gatelog-message" role="note">Settings need SKIP MANAGEMENT MANAGE.</div>';
 const sizeTiles=settings.sizes.map(sz=>{
  const used=inventory.filter(r=>parseInt(r.sizeYards,10)===parseInt(sz,10)).length+bookings.filter(b=>(String(b.status)==='BOOKED'||String(b.status)==='ON_HIRE')&&parseInt(b.sizeYards,10)===parseInt(sz,10)).length;
  return '<div class="gatelog-kpi skips-preset-tile" style="min-height:132px"><strong style="overflow-wrap:anywhere">'+sz+' yard</strong><span>'+ownedForSize(sz)+' owned · used by '+used+'</span><button type="button" class="gatelog-action danger" style="min-height:44px;margin-top:12px;padding:10px 18px" data-preset-remove="size" data-preset-value="'+sz+'" aria-label="Remove '+sz+' yard size">REMOVE</button></div>'}).join('');
 return '<div style="display:flex;gap:8px;flex-wrap:wrap"><button type="button" class="gatelog-action" style="flex:1;min-width:140px;min-height:44px" data-settings-back>‹ BACK TO SETTINGS</button><button type="button" class="gatelog-action" style="flex:1;min-width:140px;min-height:44px" data-settings-close>CLOSE SETTINGS</button></div>'
  +'<button type="button" class="gatelog-action gatelog-action-primary" id="skipsShowAddSizeBtn" style="width:100%;padding:16px 12px;font-size:14px;margin-top:12px">ADD NEW SIZE</button>'
  +(presetAddOpen.sizes?'<div class="field"><label for="skipsNewSize">Add a size (whole yards, 1–60)</label><input id="skipsNewSize" type="text" inputmode="numeric" pattern="[0-9]*" placeholder="Yards"></div><button type="button" class="gatelog-action" id="skipsAddSizeBtn">ADD SIZE</button>':'')
  +(sizeTiles?'<div class="gatelog-kpis" style="margin-top:12px">'+sizeTiles+'</div>':'<p class="gatelog-muted">No sizes yet.</p>')
  +'<p class="gatelog-muted">A preset cannot be removed while any inventory or active booking uses it — the server refuses and names the use.</p>';
}

function wireTypes(rights){
 if(!rights.manage)return; // body already shows the visible MANAGE refusal; alerting on wire fired on open
 const showAddType=$('skipsShowAddTypeBtn');
 if(showAddType)showAddType.onclick=()=>{presetAddOpen.types=!presetAddOpen.types;renderSettingModal('types');if(presetAddOpen.types){const el=$('skipsNewType');if(el)el.focus()}};
 const addType=$('skipsAddTypeBtn');
 if(addType)addType.onclick=async()=>{
  const value=$('skipsNewType').value.trim();if(!value){window.yardhubAlert('Type a type label first.');return}
  addType.disabled=true;
  try{const result=await window.DowntimeCentral.skipsSettingsAddPreset('type',value,version);applyResult(result);renderSettingModal('types');render();message('Type '+value+' added.');}catch(e){message(e.message||'Type could not be added.',true)}finally{addType.disabled=false}
 };
 document.querySelectorAll('[data-preset-remove]').forEach(btn=>{btn.onclick=async()=>{
  const kind=btn.dataset.presetRemove,value=kind==='size'?parseInt(btn.dataset.presetValue,10):btn.dataset.presetValue;
  if(!(await window.yardhubConfirm({title:'Remove this preset?',body:'Remove the '+value+(kind==='size'?' yard size':' type')+' preset? It cannot be used for new skips afterwards.',confirmLabel:'REMOVE PRESET',danger:true})))return;
  btn.disabled=true;
  try{const result=await window.DowntimeCentral.skipsSettingsRemovePreset(kind,value,version);applyResult(result);renderSettingModal('types');render();message('Preset removed.');}catch(e){message(e.message||'Preset could not be removed.',true)}finally{btn.disabled=false}
 }});
}
function wireSizes(rights){
 if(!rights.manage)return; // body already shows the visible MANAGE refusal; alerting on wire fired on open
 const showAddSize=$('skipsShowAddSizeBtn');
 if(showAddSize)showAddSize.onclick=()=>{presetAddOpen.sizes=!presetAddOpen.sizes;renderSettingModal('sizes');if(presetAddOpen.sizes){const el=$('skipsNewSize');if(el)el.focus()}};
 const addSize=$('skipsAddSizeBtn');
 if(addSize)addSize.onclick=async()=>{
  const value=parseInt($('skipsNewSize').value,10);if(!value){window.yardhubAlert('Type a size first.');return}
  addSize.disabled=true;
  try{const result=await window.DowntimeCentral.skipsSettingsAddPreset('size',value,version);applyResult(result);renderSettingModal('sizes');render();message('Size '+value+' yard added.');}catch(e){message(e.message||'Size could not be added.',true)}finally{addSize.disabled=false}
 };
 document.querySelectorAll('[data-preset-remove]').forEach(btn=>{btn.onclick=async()=>{
  const kind=btn.dataset.presetRemove,value=kind==='size'?parseInt(btn.dataset.presetValue,10):btn.dataset.presetValue;
  if(!(await window.yardhubConfirm({title:'Remove this preset?',body:'Remove the '+value+(kind==='size'?' yard size':' type')+' preset? It cannot be used for new skips afterwards.',confirmLabel:'REMOVE PRESET',danger:true})))return;
  btn.disabled=true;
  try{const result=await window.DowntimeCentral.skipsSettingsRemovePreset(kind,value,version);applyResult(result);renderSettingModal('sizes');render();message('Preset removed.');}catch(e){message(e.message||'Preset could not be removed.',true)}finally{btn.disabled=false}
 }});
}
// ---- INVENTORY (round 4, 5 Dec 2026, user's sketch): every
// inventory row as SIZE | TYPE | AMOUNT, with ADD and EDIT at the top.
// Rows are .gatelog-customer-card tiles (the app's tile pattern): size
// big, type underneath, amount on the side, counts as the secondary
// line. AMOUNT is the owned count — the sketch's "10" for 2 yard Open
// is the owned 10. Tapping a row opens the counts editor for that row
// (the same pop-up the summary group tile opens). EDIT at the top
// opens the editor for the first row (smallest size, then type); with
// live data there is only one row, so EDIT and tapping the row do the
// same thing. ADD shows the add-row form under the buttons — the same
// form, validation and server action that used to live in the counts
// editor pop-up.
function inventoryBodyHtml(rights){
 if(!rights.manage)return '<div class="gatelog-message" role="note">Settings need SKIP MANAGEMENT MANAGE.</div>';
 const rows=groups();
 const rowTiles=rows.map(g=>{
  return '<article class="gatelog-customer-card" data-inv-row-type="'+esc(g.type)+'" data-inv-row-size="'+g.sizeYards+'" tabindex="0" role="button" aria-label="Edit counts for '+g.sizeYards+' yard '+esc(g.type)+'"><div class="gatelog-customer-card-main"><strong>'+g.sizeYards+' yard</strong><span>'+esc(g.type)+'</span><small>Owned '+g.owned+' · Available '+g.available+' · Rented '+g.rented+' · Out of service '+g.outOfService+'</small></div><div><span>AMOUNT</span><strong style="font-size:20px;color:#ffd21a">'+g.owned+'</strong></div></article>'}).join('');
 const typeOptions=settings.types.map(tp=>'<option value="'+esc(tp)+'">'+esc(tp)+'</option>').join('');
 const sizeOptions=settings.sizes.map(sz=>'<option value="'+sz+'">'+sz+' yard</option>').join('');
 return '<div style="display:flex;gap:8px;flex-wrap:wrap"><button type="button" class="gatelog-action" style="flex:1;min-width:140px;min-height:44px" data-settings-back>‹ BACK TO SETTINGS</button><button type="button" class="gatelog-action" style="flex:1;min-width:140px;min-height:44px" data-settings-close>CLOSE SETTINGS</button></div>'
  +'<div class="gatelog-toolbar-actions" style="margin-top:12px"><button type="button" class="gatelog-action gatelog-action-primary" id="skipsInventoryAddBtn">ADD</button><button type="button" class="gatelog-action" id="skipsInventoryEditBtn">EDIT</button></div>'
  +(inventoryAddOpen?'<h3>ADD INVENTORY ROW</h3>'
   +((!typeOptions||!sizeOptions)?'<p class="gatelog-muted">Add a type and a size in MENU → SETTINGS first — inventory rows need both.</p>':'')
   +'<div class="field"><label for="skipsOwnedInvType">Type</label><select id="skipsOwnedInvType">'+typeOptions+'</select></div>'
   +'<div class="field"><label for="skipsOwnedInvSize">Size</label><select id="skipsOwnedInvSize">'+sizeOptions+'</select></div>'
   +'<div class="field"><label for="skipsOwnedInvOwned">Owned (how many of this size + type the yard owns)</label><input id="skipsOwnedInvOwned" type="text" inputmode="numeric" pattern="[0-9]*" value="1"></div>'
   +'<button type="button" class="gatelog-action" id="skipsOwnedInvAddBtn">ADD INVENTORY ROW</button>':'')
  +'<p class="gatelog-muted">SIZE · TYPE · AMOUNT — tap a row to edit its counts.</p>'
  +(rowTiles?'<div class="gatelog-list">'+rowTiles+'</div>':'<p class="gatelog-muted">No inventory yet — tap ADD to add the first row.</p>');
}
function wireInventory(rights){
 if(!rights.manage)return; // body already shows the visible MANAGE refusal; alerting on wire fired on open
 const addBtn=$('skipsInventoryAddBtn');
 if(addBtn)addBtn.onclick=()=>{inventoryAddOpen=!inventoryAddOpen;renderSettingModal('inventory');if(inventoryAddOpen){const el=$('skipsOwnedInvType');if(el)el.focus()}};
 const editBtn=$('skipsInventoryEditBtn');
 if(editBtn)editBtn.onclick=()=>{
  const rows=groups();
  if(!rows.length){window.yardhubAlert('No inventory rows yet — tap ADD to add the first one.');return}
  openOwned(rows[0]);
 };
 document.querySelectorAll('[data-inv-row-type]').forEach(tile=>{
  const open=()=>{const g=groupByKey(tile.dataset.invRowType,tile.dataset.invRowSize);if(g)openOwned(g)};
  tile.addEventListener('click',open);
  tile.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();open()}});
 });
 const invAdd=$('skipsOwnedInvAddBtn');
 if(invAdd)invAdd.onclick=async()=>{
  const type=$('skipsOwnedInvType').value,sizeYards=parseInt($('skipsOwnedInvSize').value,10),owned=parseInt($('skipsOwnedInvOwned').value,10);
  if(!type||!sizeYards||isNaN(owned)||owned<0){window.yardhubAlert('Pick a type and a size, and enter an owned count of 0 or more.');return}
  invAdd.disabled=true;
  try{const result=await window.DowntimeCentral.skipsInventorySet({type:type,sizeYards:sizeYards,owned:owned},version);applyResult(result);renderSettingModal('inventory');render();message(sizeYards+' yard '+type+' — owned set to '+owned+'.');}catch(e){message(e.message||'Inventory could not be saved.',true)}finally{invAdd.disabled=false}
 };
}
// ---- Statistics: per-size count of times rented. Count definition —
// a booking counts when it was actually hired: status ON_HIRE or
// COMPLETED, per sizeYards. BOOKED (merely upcoming) and CANCELLED do
// NOT count. Consequences of the status definition, recorded for the
// user to correct: an exchanged booking counts once for its old size
// (the old record becomes COMPLETED on exchange) and not yet for the
// replacement size (BOOKED until it is hired); a BOOKED booking collected
// directly without ever being delivered becomes COMPLETED and DOES count,
// even though its deliveredDate is null. Per size only, never stored —
// derived from the bookings already loaded, like filterCounts().
// Round 5 (5 Dec 2026): STATISTICS RESET stores a reset point
// (settings.statsResetAt) and counts only bookings created after it —
// the reset deletes nothing, and a later preset change must not wipe
// the point (the server threads it through the preset handlers).
function rentedCountsBySize(){
 const counts={};
 // Round 5 (5 Dec 2026): STATISTICS RESET sets settings.statsResetAt
 // (an ISO timestamp). After a reset only bookings created after that
 // point count — the bookings themselves are never deleted, so a reset
 // reads 0 immediately and counts new hires from then on.
 const resetAt=typeof settings.statsResetAt==='string'&&settings.statsResetAt?settings.statsResetAt:null;
 (bookings||[]).forEach(b=>{
  const st=String(b.status||'').toUpperCase();
  if(st!=='ON_HIRE'&&st!=='COMPLETED')return;
  if(resetAt&&!(String(b.createdAt||'')>resetAt))return;
  const size=parseInt(b.sizeYards,10)||0;
  counts[size]=(counts[size]||0)+1;
 });
 return counts;
}
function statsBodyHtml(rights){
 const counts=rentedCountsBySize();
 // Every preset size is listed (even at 0), plus any size that appears
 // on a hired/completed booking whose preset has since been removed.
 const sizes=new Set(settings.sizes.map(sz=>parseInt(sz,10)||0));
 Object.keys(counts).forEach(k=>sizes.add(parseInt(k,10)||0));
 const ordered=[...sizes].filter(sz=>sz>0).sort((a,b)=>a-b);
 const tiles=ordered.map(sz=>'<div class="gatelog-stat"><span>'+sz+' YARD</span><strong>'+(counts[sz]||0)+'</strong><small>'+((counts[sz]||0)===1?'time rented':'times rented')+'</small></div>').join('');
 const resetAt=typeof settings.statsResetAt==='string'&&settings.statsResetAt?settings.statsResetAt:null;
 const resetLine=resetAt?'Statistics reset on '+new Date(resetAt).toLocaleString('en-GB',{day:'2-digit',month:'short',hour:'2-digit',minute:'2-digit'})+' — only bookings created after that count.':'Counting every hired booking — no reset yet.';
 return '<div style="display:flex;gap:8px;flex-wrap:wrap"><button type="button" class="gatelog-action" style="flex:1;min-width:140px;min-height:44px" data-settings-back>‹ BACK TO SETTINGS</button><button type="button" class="gatelog-action" style="flex:1;min-width:140px;min-height:44px" data-settings-close>CLOSE SETTINGS</button></div>'
  +'<p class="gatelog-muted">Counts bookings that were actually hired — ON HIRE or COMPLETED — per size. Upcoming (BOOKED) and cancelled bookings do not count.</p>'
  +(tiles?'<div class="gatelog-statistics-grid">'+tiles+'</div>':'<p class="gatelog-muted">No sizes set yet — add them in TYPES / SIZES.</p>')
  +'<p class="gatelog-muted">'+resetLine+'</p>'
  +(rights&&rights.manage?'<div class="gatelog-toolbar-actions"><button type="button" class="gatelog-action" id="skipsStatsResetBtn">STATISTICS RESET</button></div>':'');
}
// ---- STATISTICS RESET (round 5): a plain confirm, not a typed
// confirmation — the reset deletes nothing (the bookings stay), it only
// moves the counting baseline to now, and it is undone only by new
// bookings being hired. MANAGE-only, same gate as the rest of settings.
function wireStats(rights){
 if(!rights.manage)return; // body already shows the visible MANAGE refusal; alerting on wire fired on open
 const btn=$('skipsStatsResetBtn');
 if(!btn)return;
 btn.onclick=async()=>{
  if(!(await window.yardhubConfirm({title:'Reset the booking statistics to 0?',body:'The bookings themselves stay — only bookings created after now will count.',confirmLabel:'RESET STATISTICS',danger:true})))return;
  btn.disabled=true;
  try{const result=await window.DowntimeCentral.skipsStatsReset(version);applyResult(result);renderSettingModal('statistics');render();message('Statistics reset — counts start again from now.');}catch(e){message(e.message||'Statistics could not be reset.',true)}finally{btn.disabled=false}
 };
}
const SETTING_TITLES={types:'SKIP MANAGEMENT - TYPE',sizes:'SKIP MANAGEMENT - SIZE',inventory:'SKIP MANAGEMENT SETTINGS · INVENTORY',statistics:'SKIP MANAGEMENT SETTINGS · STATISTICS'};
const SETTING_BODY_IDS={types:'skipsSettingsTypesBody',sizes:'skipsSettingsSizesBody',inventory:'skipsSettingsInventoryBody',statistics:'skipsSettingsStatsBody'};
const SETTING_MODAL_IDS={types:'skipsSettingsTypesModal',sizes:'skipsSettingsSizesModal',inventory:'skipsSettingsInventoryModal',statistics:'skipsSettingsStatsModal'};
function renderSettingModal(key){
 ensurePopup(SETTING_MODAL_IDS[key],SETTING_TITLES[key],SETTING_BODY_IDS[key]);
 const body=$(SETTING_BODY_IDS[key]);
 if(!body)return;
 const rights=skipsRights();
 if(key==='types'){body.innerHTML=typesBodyHtml(rights);wireTypes(rights)}
 else if(key==='sizes'){body.innerHTML=sizesBodyHtml(rights);wireSizes(rights)}
 else if(key==='inventory'){body.innerHTML=inventoryBodyHtml(rights);wireInventory(rights)}
 else{body.innerHTML=statsBodyHtml(rights);wireStats(rights)}
 wireSettingsBack();
}
function openSettingsView(key){
 hideAllSettingsModals();
 renderSettingModal(key);
 showPopup(SETTING_MODAL_IDS[key]);
}
// ---- openOwned(null) opens the INVENTORY pop-up with its add form
// already open. (Round 5 removed the summary's empty-state ADD button,
// so the first row is added only from settings → INVENTORY → ADD.)
async function openInventoryAdd(){
 if(!skipsRights().edit&&!skipsRights().manage){window.yardhubAlert(window.YARDHUB_WORDING.SKIPS_MANAGE);return}
 if(!loaded){try{await load()}catch(e){/* load() already reports the failure */}}
 inventoryAddOpen=true;
 openSettingsView('inventory');
}
// ---- Summary filter pop-ups, round 3 (5 Dec 2026): the summary used to
// show one chip per size and one per type, all at once. Only two controls
// remain — "All sizes" and "All types" — and tapping one opens a pop-up
// with the specific sizes/types plus an "All" option to clear that
// filter. POP-UP, not a drop-down: tiles/pop-ups is the app-wide pattern
// (same body-level .gatelog-modal as settings, via ensurePopup) and the
// option list is short. The options reuse the existing
// .gatelog-period-tab chips, so the selected option shows the same
// yellow is-active as the old chips did. Picking an option sets exactly
// the same sizeFilter/typeFilter the old chips set, so filteredGroups()
// — and the groups shown — are unchanged. The pop-up closes outright
// (X, backdrop or Escape); it never goes back to the settings hub, which
// is why its close buttons are re-wired away from popupClose() here.
let filterPopKind=null;
function filterPopOptionsHtml(){
 const opts=filterPopKind==='size'?['ALL',...settings.sizes.map(String)]:['ALL',...settings.types];
 const current=filterPopKind==='size'?sizeFilter:typeFilter;
 const label=v=>filterPopKind==='size'?(v==='ALL'?'All sizes':v+' yard'):(v==='ALL'?'All types':v);
 return '<p class="gatelog-modal-intro">Show groups of one '+(filterPopKind==='size'?'size':'type')+', or all '+(filterPopKind==='size'?'sizes':'types')+'.</p>'
  +'<div class="gatelog-period-tabs" role="group" aria-label="Filter by '+(filterPopKind==='size'?'size':'type')+'">'
  +opts.map(v=>'<button type="button" class="gatelog-period-tab'+(current===v?' is-active':'')+'" data-filter-pick="'+filterPopKind+'" data-filter-value="'+esc(v)+'">'+esc(label(v))+'</button>').join('')
  +'</div>';
}
function openFilterPop(kind){
 filterPopKind=kind;
 ensurePopup('skipsFilterModal',kind==='size'?'SKIP MANAGEMENT · FILTER BY SIZE':'SKIP MANAGEMENT · FILTER BY TYPE','skipsFilterBody');
 // ensurePopup only sets the title when it creates the modal; a second
 // open for the other kind must refresh it.
 const title=$('skipsFilterModalTitle');
 if(title)title.textContent=kind==='size'?'SKIP MANAGEMENT · FILTER BY SIZE':'SKIP MANAGEMENT · FILTER BY TYPE';
 const body=$('skipsFilterBody');
 if(body)body.innerHTML=filterPopOptionsHtml();
 const modal=$('skipsFilterModal');
 if(modal)modal.querySelectorAll('[data-popup-close]').forEach(b=>{b.onclick=()=>closeFilterPop()});
 wireFilterPop();
 showPopup('skipsFilterModal');
}
function wireFilterPop(){
 document.querySelectorAll('[data-filter-pick]').forEach(btn=>{btn.onclick=()=>{
  if(btn.dataset.filterPick==='size')sizeFilter=btn.dataset.filterValue;else typeFilter=btn.dataset.filterValue;
  view='summary';
  closeFilterPop();
  render();
 }});
}
function closeFilterPop(){
 const modal=$('skipsFilterModal');
 if(modal)modal.hidden=true;
 filterPopKind=null;
 syncModalBodyClass();
}
// ---- Owned counts, from a summary group tile or an INVENTORY row.
// Same inventory-set / mark-repaired / inventory-remove server actions
// and validation as the old settings OWNED COUNTS section, same SKIPS
// MANAGE gate. The ADD INVENTORY ROW form used to ride along in this
// pop-up; round 4 moved it to the INVENTORY pop-up, under ADD (a new
// size + type combination has no tile to tap — the INVENTORY pop-up is
// where it is added now). This editor keeps owned / SAVE / REMOVE /
// MARK REPAIRED only.
function ownedBodyHtml(g){
 if(!g)return '<p class="gatelog-muted">No inventory row selected.</p>';
 const manage=skipsRights().manage;
 return '<p class="gatelog-muted">Owned '+g.owned+' · Available '+g.available+' · Rented '+g.rented+' · Out of service '+g.outOfService+'</p>'
  +(manage?'':'<div class="gatelog-message" role="note">You can mark a skip repaired (EDIT). Changing owned counts or removing the row needs SKIP MANAGEMENT MANAGE — ask your manager.</div>')
  +'<div class="field"><label for="skipsOwnedEdit">Owned (how many of this size + type the yard owns)</label><input id="skipsOwnedEdit" type="text" inputmode="numeric" pattern="[0-9]*" value="'+g.owned+'"'+(manage?'':' readonly')+'></div>'
  +'<div style="display:grid;gap:8px;margin-top:12px">'
  +(manage?'<button type="button" class="gatelog-action gatelog-action-primary" id="skipsOwnedSaveBtn" style="width:100%;min-height:44px">SAVE</button>':'')
  +(g.outOfService>0?'<button type="button" class="gatelog-action" id="skipsOwnedRepairedBtn" style="width:100%;min-height:44px">MARK REPAIRED</button>':'')
  +(manage?'<button type="button" class="gatelog-action danger" id="skipsOwnedRemoveBtn" style="width:100%;min-height:44px;margin-top:8px">REMOVE</button>':'')
  +'</div>'
  +'<p class="gatelog-muted">MARK REPAIRED returns one out-of-service unit of that size + type to service. REMOVE deletes the inventory row for that size + type (refused while it is rented).</p>';
}

function renderOwnedModal(){
 const g=ownedGroup?groupByKey(ownedGroup.type,ownedGroup.sizeYards):null;
 if(ownedGroup&&!g){closeOwned();return}
 ensurePopup('skipsOwnedModal',g?g.sizeYards+' YARD '+String(g.type||'').toUpperCase()+' · COUNTS':'ADD INVENTORY ROW','skipsOwnedBody');
 const title=$('skipsOwnedModalTitle');
 if(title)title.textContent=g?g.sizeYards+' YARD '+String(g.type||'').toUpperCase()+' · COUNTS':'ADD INVENTORY ROW';
 const body=$('skipsOwnedBody');
 if(body)body.innerHTML=ownedBodyHtml(g);
 wireOwned(g);
}
async function openOwned(g){
 if(!skipsRights().edit&&!skipsRights().manage){window.yardhubAlert(window.YARDHUB_WORDING.SKIPS_MANAGE);return}
 if(!loaded){try{await load()}catch(e){/* load() already reports the failure */}}
 if(!g){await openInventoryAdd();return}
 ownedGroup={type:g.type,sizeYards:g.sizeYards};
 renderOwnedModal();
 showPopup('skipsOwnedModal');
}
function closeOwned(){
 const modal=$('skipsOwnedModal');
 if(modal)modal.hidden=true;
 ownedGroup=null;
 syncModalBodyClass();
}
function wireOwned(g){
 const saveBtn=$('skipsOwnedSaveBtn');
 if(saveBtn)saveBtn.onclick=async()=>{
  const owned=parseInt($('skipsOwnedEdit').value,10);
  if(isNaN(owned)||owned<0){window.yardhubAlert('Owned must be 0 or more.');return}
  saveBtn.disabled=true;
  try{const result=await window.DowntimeCentral.skipsInventorySet({type:g.type,sizeYards:g.sizeYards,owned:owned},version);applyResult(result);renderOwnedModal();render();message(g.sizeYards+' yard '+g.type+' — owned set to '+owned+'.');}catch(e){message(e.message||'Inventory could not be saved.',true)}finally{saveBtn.disabled=false}
 };
 const repBtn=$('skipsOwnedRepairedBtn');
 if(repBtn)repBtn.onclick=async()=>{
  repBtn.disabled=true;
  try{const result=await window.DowntimeCentral.skipsMarkRepaired(g.type,g.sizeYards,version);applyResult(result);renderOwnedModal();render();message('One '+g.sizeYards+' yard '+g.type+' skip marked repaired — back in service.');}catch(e){message(e.message||'Skip could not be marked repaired.',true)}finally{repBtn.disabled=false}
 };
 const remBtn=$('skipsOwnedRemoveBtn');
 if(remBtn)remBtn.onclick=async()=>{
  if(!(await window.yardhubConfirm({title:'Remove this inventory row?',body:'Remove the inventory row for '+g.sizeYards+' yard '+g.type+' (owned '+g.owned+')?',confirmLabel:'REMOVE ROW',danger:true})))return;
  remBtn.disabled=true;
  try{const result=await window.DowntimeCentral.skipsInventoryRemove(g.type,g.sizeYards,version);applyResult(result);closeOwned();render();message('Inventory row for '+g.sizeYards+' yard '+g.type+' removed.');}catch(e){message(e.message||'Inventory row could not be removed.',true)}finally{remBtn.disabled=false}
 };
}
document.addEventListener('keydown',e=>{
 if(e.key!=='Escape')return;
 // Topmost first: the filter pop-up closes outright; the owned-counts
 // editor closes outright (it opens on top of the INVENTORY pop-up, so
 // it goes before the per-setting pop-ups); a per-setting pop-up goes
 // back to the hub; the hub closes outright. stopImmediatePropagation
 // so a booking detail pop-up underneath is not closed by the same
 // keypress.
 const filter=$('skipsFilterModal');
 if(filter&&!filter.hidden){closeFilterPop();e.stopImmediatePropagation();return}
 const owned=$('skipsOwnedModal');
 if(owned&&!owned.hidden){closeOwned();e.stopImmediatePropagation();return}
 const settingOpen=['skipsSettingsTypesModal','skipsSettingsSizesModal','skipsSettingsInventoryModal','skipsSettingsStatsModal'].find(id=>{const m=$(id);return m&&!m.hidden});
 if(settingOpen){backToSettingsHub();e.stopImmediatePropagation();return}
 const hub=$('skipsSettingsModal');
 if(hub&&!hub.hidden){closeSettings();e.stopImmediatePropagation()}
});
async function load(){
 const offline=window.YARDHUB_GITHUB_OFFLINE===true;
 try{
  const result=await window.DowntimeCentral.state();
  inventory=Array.isArray(result.payload?.skips?.inventory)?result.payload.skips.inventory:[];
  settings=result.payload?.skips?.settings||{types:[],sizes:[]};
  bookings=Array.isArray(result.payload?.bookings?.bookings)?result.payload.bookings.bookings:[];
  version=parseInt(result.version,10)||version;loaded=true;render();
  if(offline)message('OFFLINE · CACHED DATA · READ ONLY — bookings and skip changes need a connection.',true);
 }catch(error){message(error.message||'Skip Management could not be loaded.',true);render();}
}
function open(){
 const disabled=window.YARDHUB_ACTIVE_COMPANY?.disabledModules;
 if(Array.isArray(disabled)&&disabled.map(v=>String(v).toUpperCase()).includes('SKIPS')){window.yardhubAlert(window.YARDHUB_WORDING.MODULE_DISABLED);return}
 const hub=$('yardHub');if(!hub||hub.hidden)return;
 const show=()=>{if(window.BOOKING&&typeof window.BOOKING.showHome==='function')window.BOOKING.showHome();const bookingMsg=$('bookingMessage');if(bookingMsg){bookingMsg.textContent='';bookingMsg.classList.remove('error')}ensureWorkspace();document.querySelectorAll('.yard-hub-inner>.yard-hero,.yard-hub-inner>.yard-modules-heading,.yard-hub-inner>.yard-grid,.yard-hub-inner>footer.yard-hub-footer').forEach(x=>x.hidden=true);$('skipsWorkspace').hidden=false;window.scrollTo({top:0,behavior:'instant'});return load().catch(e=>message(e.message,true))};
 if(typeof window.YARDHUB_OPEN_MODULE==='function')window.YARDHUB_OPEN_MODULE('skips',show).catch(()=>{});
 else show();
}
window.SKIPS={open,showHome,render,load,openSettings,closeSettings,openSettingsView,openOwned,closeOwned,openInventoryAdd,rentedCountsBySize,summaryCounts,groups,rentedRows,filteredGroups,rights:skipsRights,bookingRights:bookingRights,setVersion:v=>{version=parseInt(v,10)||0},setTestState:o=>{if(o.inventory)inventory=o.inventory;if(o.bookings)bookings=o.bookings;if(o.settings)settings=o.settings;if(o.version!==undefined)version=parseInt(o.version,10)||0;if(o.view)view=o.view;if(o.sizeFilter)sizeFilter=o.sizeFilter;if(o.typeFilter)typeFilter=o.typeFilter;if(o.tileFilter)tileFilter=o.tileFilter;}};
})();

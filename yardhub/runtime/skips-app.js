(()=>{'use strict';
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
 if(rights.root)return 'You are signed in as '+esc(who)+', but this tab could not confirm your SKIPS rights. Close this tab, open a fresh tab and sign in again.';
 return 'You can read the skip counts. Changing inventory needs SKIPS MANAGE permission for your Worksite Role — ask DEV to set it in ACCESS AND RIGHTS.';
}
function message(text,isError){const node=$('skipsMessage');if(!node)return;node.textContent=text||'';node.classList.toggle('error',!!isError)}
function ensureWorkspace(){let host=$('skipsWorkspace');if(host)return host;const parent=document.querySelector('.yard-hub-inner');if(!parent)return null;host=document.createElement('section');host.id='skipsWorkspace';host.hidden=true;parent.insertBefore(host,parent.querySelector('.yard-hub-footer'));return host}
function showHome(){const host=$('skipsWorkspace');if(host)host.hidden=true;document.querySelectorAll('.yard-hub-inner>.yard-hero,.yard-hub-inner>.yard-modules-heading,.yard-hub-inner>.yard-grid,.yard-hub-inner>footer.yard-hub-footer').forEach(x=>x.hidden=false);window.dispatchEvent(new Event('yard-hub:shown'));window.scrollTo({top:0,behavior:'instant'})}

let inventory=[],settings={types:[],sizes:[]},bookings=[],version=0,loaded=false;
let view='summary',sizeFilter='ALL',typeFilter='ALL',tileFilter='ALL';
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
  +'<details class="gatelog-main-menu" id="skipsMainMenu"><summary class="gatelog-hero-icon gatelog-main-menu-trigger" aria-label="Open SKIPS main menu" title="SKIPS Main Menu"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6h16M4 12h16M4 18h16"/></svg><span class="ws-head-word" aria-hidden="true">MENU</span></summary>'
  +'<nav class="gatelog-main-menu-panel" aria-label="SKIPS Main Menu">'+(rights&&rights.manage?'<button id="skipsMenuSettings" type="button">⚙ &nbsp; SETTINGS</button>':'')+'<button id="skipsMenuRefresh" type="button">↻ &nbsp; REFRESH DATA</button><button id="skipsMenuHome" type="button">⌂ &nbsp; BACK TO WS PILOT</button></nav></details>'
  +'<button class="gatelog-hero-icon" id="skipsHome" type="button" aria-label="Return to WS PILOT" title="Return to WS PILOT"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m3.5 10 8.5-7 8.5 7v10.5h-6v-7h-5v7h-6z"/></svg><span class="ws-head-word" aria-hidden="true">HOME</span></button>'
  +'</div></div>'
  +'<div class="gatelog-hero-title"><h1><span class="gatelog-title-slash">/</span><span class="gatelog-title-main">SKI</span><span class="gatelog-title-light">PS</span></h1><p>SKIP COUNTS · SIZES, TYPES AND HIRE STATUS</p></div>'
  +'</header>';
}
function render(){
 const host=ensureWorkspace();if(!host)return;
 const rights=skipsRights();const bRights=bookingRights();const today=todayISO();
 const counts=summaryCounts(null,today);
 const list=filteredGroups(today);
 const sizeChips=['ALL',...settings.sizes.map(String)];
 const typeChips=['ALL',...settings.types];
 // OVERDUE tile turns red when > 0. No new CSS class exists for it, so the
 // red uses an inline style in the existing danger palette (#ff9d8f, as
 // used for danger buttons in the shared stylesheet); inline style wins
 // the cascade outright, so it renders.
 const overdueStrong=counts.overdue>0?'<strong style="color:#ff9d8f">'+counts.overdue+'</strong>':'<strong>'+counts.overdue+'</strong>';
 host.innerHTML='<div class="gatelog-screen skips-screen">'
  +heroHtml(rights)
  +'<div class="gatelog-toolbar skips-stats"><div class="gatelog-kpis">'
  +'<div class="gatelog-kpi" data-skips-tile="ALL"><strong>'+counts.total+'</strong><span>TOTAL SKIPS</span></div>'
  +'<div class="gatelog-kpi" data-skips-tile="AVAILABLE"><strong>'+counts.available+'</strong><span>AVAILABLE</span></div>'
  +'<div class="gatelog-kpi" data-skips-tile="RENTED"><strong>'+counts.rented+'</strong><span>RENTED</span></div>'
  +'<div class="gatelog-kpi" data-skips-tile="OVERDUE">'+overdueStrong+'<span>OVERDUE</span></div>'
  +'</div></div>'
  +'<div class="gatelog-toolbar"><span class="gatelog-muted">OUT OF SERVICE: '+counts.outOfService+' unit'+(counts.outOfService===1?'':'s')+'</span></div>'
  +(rights.offline?'<div class="gatelog-message" role="status">You\'re offline — you can look, but bookings and skip changes need a connection.</div>':'')
  +'<div id="skipsMessage" class="gatelog-message" role="status"></div>'
  +(view==='available'?availableHtml(bRights)
    :view==='rented'?rentedHtml(bRights,today)
    :summaryHtml(rights,list,counts,sizeChips,typeChips,today))
  +'</div>';
 $('skipsHome').onclick=showHome;
 const menu=$('skipsMainMenu');
 const menuSettings=$('skipsMenuSettings');
 if(menuSettings)menuSettings.onclick=()=>{if(menu)menu.open=false;openSettings()};
 const menuRefresh=$('skipsMenuRefresh');
 if(menuRefresh)menuRefresh.onclick=()=>{if(menu)menu.open=false;load().catch(e=>message(e.message||'Skips could not be refreshed.',true))};
 const menuHome=$('skipsMenuHome');
 if(menuHome)menuHome.onclick=()=>{if(menu)menu.open=false;showHome()};
 const sessionUserEl=$('skipsSessionUser');
 if(sessionUserEl){const s=window.DowntimeCentral?.session;sessionUserEl.textContent=String(s?.user?.displayName||s?.user?.username||s?.username||s?.name||'—').toUpperCase()}
 $('skipsRefresh').onclick=()=>{load().catch(e=>message(e.message||'Skips could not be refreshed.',true))};
 host.querySelectorAll('[data-skips-tile]').forEach(tile=>{tile.onclick=()=>{tileFilter=tile.dataset.skipsTile;view='summary';render()}});
 host.querySelectorAll('[data-skips-view]').forEach(btn=>{btn.onclick=()=>{view=btn.dataset.skipsView;render()}});
 host.querySelectorAll('[data-size-filter]').forEach(btn=>{btn.onclick=()=>{sizeFilter=btn.dataset.sizeFilter;view='summary';render()}});
 host.querySelectorAll('[data-type-filter]').forEach(btn=>{btn.onclick=()=>{typeFilter=btn.dataset.typeFilter;view='summary';render()}});
 const clearBtn=$('skipsClearFilters');if(clearBtn)clearBtn.onclick=()=>{sizeFilter='ALL';typeFilter='ALL';tileFilter='ALL';render()};
 wireAvailable(bRights);
 wireRented(bRights);
 wireSettings(rights);
}
function summaryHtml(rights,list,counts,sizeChips,typeChips,today){
 const filtersActive=sizeFilter!=='ALL'||typeFilter!=='ALL'||tileFilter!=='ALL';
 // Search is not applicable to counts: groups are counts by size + type,
 // not individual records, so there is nothing to search.
 return '<section class="gatelog-register"><div class="gatelog-register-heading"><h2>SKIP SUMMARY</h2><span class="gatelog-muted">'+today+' · '+list.length+' group'+(list.length===1?'':'s')+'</span></div>'
  +'<div class="gatelog-register-body">'
  +'<div class="gatelog-filters" role="group" aria-label="Filter by size">'+sizeChips.map(s=>'<button type="button" class="gatelog-period-tab'+(sizeFilter===s?' is-active':'')+'" data-size-filter="'+s+'">'+(s==='ALL'?'All sizes':s+' yard')+'</button>').join('')+'</div>'
  +'<div class="gatelog-filters" role="group" aria-label="Filter by type">'+typeChips.map(tp=>'<button type="button" class="gatelog-period-tab'+(typeFilter===tp?' is-active':'')+'" data-type-filter="'+tp+'">'+(tp==='ALL'?'All types':tp)+'</button>').join('')+'</div>'
  +(filtersActive?'<button type="button" id="skipsClearFilters">Clear filters</button>':'')
  +'<div class="gatelog-toolbar-actions skips-main-actions"><button type="button" class="gatelog-action" data-skips-view="available">AVAILABLE ('+counts.available+')</button><button type="button" class="gatelog-action" data-skips-view="rented">RENTED ('+counts.rented+')</button></div>'
  +(rights.view?'':'<div class="gatelog-message" role="note">'+noticeText()+'</div>')
  +'<div class="gatelog-list" id="skipsList">'+(groups().length===0?'<div class="gatelog-empty" role="status">'+(settings.types.length===0||settings.sizes.length===0?'No skip types or sizes set yet — add them in MENU → SETTINGS.':'No skip inventory yet — set the owned counts in MENU → SETTINGS.')+'</div>':(list.length?list.map(g=>groupRow(g)).join(''):'<div class="gatelog-empty" role="status">No groups match these filters.</div>'))+'</div>'
  +'</div></section>';
}
function groupRow(g){
 return '<article class="gatelog-row skips-row"><div class="gatelog-row-main"><strong>'+g.sizeYards+' yard '+esc(g.type)+'</strong><span>Owned '+g.owned+' · Available '+g.available+' · Rented '+g.rented+' · Out of service '+g.outOfService+'</span></div></article>';
}
function availableHtml(bRights){
 const avail=groups().filter(g=>g.available>0);
 return '<section class="gatelog-register"><div class="gatelog-register-heading"><h2>AVAILABLE SKIPS</h2><span class="gatelog-muted">'+avail.reduce((n,g)=>n+g.available,0)+' available</span></div>'
  +'<div class="gatelog-register-body"><div class="gatelog-toolbar-actions"><button type="button" class="gatelog-action" data-skips-view="summary">← SUMMARY</button></div>'
  +(bRights.create?'':'<div class="gatelog-message" role="note">You can view skips but not book them — booking needs BOOKING INPUT permission.</div>')
  +(avail.length?avail.map(g=>'<article class="gatelog-row skips-row"><div class="gatelog-row-main"><strong>'+g.sizeYards+' yard '+esc(g.type)+'</strong><span>'+g.available+' available · Owned '+g.owned+' · Rented '+g.rented+'</span></div><div class="gatelog-row-side">'
   +(bRights.create?'<button type="button" class="gatelog-action gatelog-action-primary" data-skips-book-size="'+g.sizeYards+'" data-skips-book-type="'+esc(g.type)+'">BOOK</button>':'')
   +'</div></article>').join(''):'<div class="gatelog-empty" role="status">'+(settings.types.length===0||settings.sizes.length===0?'No skip types or sizes set yet — add them in MENU → SETTINGS.':'No skips available — everything owned is rented or out of service.')+'</div>')
  +'</div></section>';
}
function rentedHtml(bRights,today){
 const rows=rentedRows(today);
 return '<section class="gatelog-register"><div class="gatelog-register-heading"><h2>RENTED SKIPS</h2><span class="gatelog-muted">'+rows.length+' out on hire · size + due date only</span></div>'
  +'<div class="gatelog-register-body"><div class="gatelog-toolbar-actions"><button type="button" class="gatelog-action" data-skips-view="summary">← SUMMARY</button></div>'
  +(rows.length?rows.map(r=>'<article class="gatelog-row skips-row"><div class="gatelog-row-main"><strong>'+r.sizeYards+' yard '+esc(r.type)+'</strong><span>Due back '+fmtDate(r.hireEndDate)+' · '+esc(r.daysLabel)+'</span></div><div class="gatelog-row-side">'
   +(bRights.create?'<button type="button" class="gatelog-action" data-skips-collect="'+esc(r.bookingId)+'">MARK COLLECTED</button>':'')
   +'</div></article>').join(''):'<div class="gatelog-empty" role="status">No skips out on hire.</div>')
  +'</div></section>';
}
function wireAvailable(bRights){
 document.querySelectorAll('[data-skips-book-size]').forEach(btn=>{btn.onclick=()=>{
  if(!bRights.create){alert('BOOKING INPUT permission is required to book a skip.');return}
  if(!window.BOOKING||typeof window.BOOKING.openCreate!=='function'){alert('The BOOKING module is not loaded yet. Refresh and try again.');return}
  // The shared booking form opens with this size + type pre-filled and locked.
  window.BOOKING.openCreate({sizeYards:parseInt(btn.dataset.skipsBookSize,10),type:btn.dataset.skipsBookType});
 }});
}
function wireRented(bRights){
 document.querySelectorAll('[data-skips-collect]').forEach(btn=>{btn.onclick=async()=>{
  if(!bRights.create){alert('BOOKING INPUT permission is required to mark a skip collected.');return}
  if(!window.BOOKING||typeof window.BOOKING.markCollected!=='function'){alert('The BOOKING module is not loaded yet. Refresh and try again.');return}
  const damaged=window.confirm('Skip came back damaged? OK = damaged (adds one to out of service), Cancel = fine (back to available).');
  btn.disabled=true;
  try{await window.BOOKING.markCollected(btn.dataset.skipsCollect,damaged);await load();message(damaged?'Skip collected — one more out of service (damaged).':'Skip collected — back to available.')}catch(e){message(e.message||'Skip could not be collected.',true)}finally{btn.disabled=false}
 }});
}
// Settings content for the pop-up (point 3): the SAME content as the old
// inline settings view — TYPES rows + add field + ADD TYPE, SIZES rows +
// add field + ADD SIZE, the preset-removal note, OWNED COUNTS rows +
// add-inventory fields + ADD INVENTORY ROW, the repaired note — minus the
// outer section wrapper, the heading (the modal head already carries the
// SKIPS SETTINGS title) and the ← SUMMARY back button (X / backdrop /
// Escape replace it).
function settingsBodyHtml(rights){
 if(!rights.manage)return '<div class="gatelog-message" role="note">Settings need SKIPS MANAGE.</div>';
 const typeRows=settings.types.map(tp=>{
  const used=inventory.filter(r=>String(r.type)===tp).length+bookings.filter(b=>(String(b.status)==='BOOKED'||String(b.status)==='ON_HIRE')&&String(b.type)===tp).length;
  return '<p>'+esc(tp)+' · used by '+used+' <button type="button" data-preset-remove="type" data-preset-value="'+esc(tp)+'">REMOVE</button></p>'}).join('');
 const sizeRows=settings.sizes.map(sz=>{
  const used=inventory.filter(r=>parseInt(r.sizeYards,10)===parseInt(sz,10)).length+bookings.filter(b=>(String(b.status)==='BOOKED'||String(b.status)==='ON_HIRE')&&parseInt(b.sizeYards,10)===parseInt(sz,10)).length;
  return '<p>'+sz+' yard · used by '+used+' <button type="button" data-preset-remove="size" data-preset-value="'+sz+'">REMOVE</button></p>'}).join('');
 const invRows=groups().map((g,i)=>{
  return '<article class="gatelog-row skips-row"><div class="gatelog-row-main"><strong>'+g.sizeYards+' yard '+esc(g.type)+'</strong><span>Rented '+g.rented+' · Out of service '+g.outOfService+'</span></div>'
  +'<div class="gatelog-row-side"><label>Owned <input id="skipsOwned-'+i+'" type="text" inputmode="numeric" pattern="[0-9]*" value="'+g.owned+'" style="width:70px"></label> '
  +'<button type="button" data-inv-save="'+i+'">SAVE</button> '
  +(g.outOfService>0?'<button type="button" data-inv-repaired="'+i+'">MARK REPAIRED</button> ':'')
  +'<button type="button" data-inv-remove="'+i+'">REMOVE</button></div></article>'}).join('');
 const typeOptions=settings.types.map(tp=>'<option value="'+esc(tp)+'">'+esc(tp)+'</option>').join('');
 const sizeOptions=settings.sizes.map(sz=>'<option value="'+sz+'">'+sz+' yard</option>').join('');
 return '<h3>TYPES</h3>'+(typeRows||'<p class="gatelog-muted">No types yet.</p>')
  +'<div class="field"><label for="skipsNewType">Add a type</label><input id="skipsNewType" maxlength="30" placeholder="Type name"></div><button type="button" class="gatelog-action" id="skipsAddTypeBtn">ADD TYPE</button>'
  +'<h3>SIZES (YARDS)</h3>'+(sizeRows||'<p class="gatelog-muted">No sizes yet.</p>')
  +'<div class="field"><label for="skipsNewSize">Add a size (whole yards, 1–60)</label><input id="skipsNewSize" type="text" inputmode="numeric" pattern="[0-9]*" placeholder="Yards"></div><button type="button" class="gatelog-action" id="skipsAddSizeBtn">ADD SIZE</button>'
  +'<p class="gatelog-muted">A preset cannot be removed while any inventory or active booking uses it — the server refuses and names the use.</p>'
  +'<h3>OWNED COUNTS</h3>'
  +(invRows||'<p class="gatelog-muted">No inventory rows yet — add the first one below.</p>')
  +((!typeOptions||!sizeOptions)?'<p class="gatelog-muted">Add a type and a size above first — inventory rows need both.</p>':'')+'<div class="field"><label for="skipsInvType">Add inventory — type</label><select id="skipsInvType">'+typeOptions+'</select></div>'
  +'<div class="field"><label for="skipsInvSize">Add inventory — size</label><select id="skipsInvSize">'+sizeOptions+'</select></div>'
  +'<div class="field"><label for="skipsInvOwned">Owned (how many of this size + type the yard owns)</label><input id="skipsInvOwned" type="text" inputmode="numeric" pattern="[0-9]*" value="1"></div>'
  +'<button type="button" class="gatelog-action" id="skipsInvAddBtn">ADD INVENTORY ROW</button>'
  +'<p class="gatelog-muted">MARK REPAIRED returns one out-of-service unit of that size + type to service. REMOVE deletes the inventory row for that size + type (refused while it is rented).</p>';
}
function wireSettings(rights){
 if(!rights.manage)return;
 const addType=$('skipsAddTypeBtn');
 if(addType)addType.onclick=async()=>{
  const value=$('skipsNewType').value.trim();if(!value){alert('Type a type label first.');return}
  addType.disabled=true;
  try{const result=await window.DowntimeCentral.skipsSettingsAddPreset('type',value,version);applyResult(result);renderSettingsModal();render();message('Type '+value+' added.');}catch(e){message(e.message||'Type could not be added.',true)}finally{addType.disabled=false}
 };
 const addSize=$('skipsAddSizeBtn');
 if(addSize)addSize.onclick=async()=>{
  const value=parseInt($('skipsNewSize').value,10);if(!value){alert('Type a size first.');return}
  addSize.disabled=true;
  try{const result=await window.DowntimeCentral.skipsSettingsAddPreset('size',value,version);applyResult(result);renderSettingsModal();render();message('Size '+value+' yard added.');}catch(e){message(e.message||'Size could not be added.',true)}finally{addSize.disabled=false}
 };
 document.querySelectorAll('[data-preset-remove]').forEach(btn=>{btn.onclick=async()=>{
  const kind=btn.dataset.presetRemove,value=kind==='size'?parseInt(btn.dataset.presetValue,10):btn.dataset.presetValue;
  if(!window.confirm('Remove the '+value+(kind==='size'?' yard size':' type')+' preset?'))return;
  btn.disabled=true;
  try{const result=await window.DowntimeCentral.skipsSettingsRemovePreset(kind,value,version);applyResult(result);renderSettingsModal();render();message('Preset removed.');}catch(e){message(e.message||'Preset could not be removed.',true)}finally{btn.disabled=false}
 }});
 const invAdd=$('skipsInvAddBtn');
 if(invAdd)invAdd.onclick=async()=>{
  const type=$('skipsInvType').value,sizeYards=parseInt($('skipsInvSize').value,10),owned=parseInt($('skipsInvOwned').value,10);
  if(!type||!sizeYards||isNaN(owned)||owned<0){alert('Pick a type and a size, and enter an owned count of 0 or more.');return}
  invAdd.disabled=true;
  try{const result=await window.DowntimeCentral.skipsInventorySet({type:type,sizeYards:sizeYards,owned:owned},version);applyResult(result);renderSettingsModal();render();message(sizeYards+' yard '+type+' — owned set to '+owned+'.');}catch(e){message(e.message||'Inventory could not be saved.',true)}finally{invAdd.disabled=false}
 };
 document.querySelectorAll('[data-inv-save]').forEach(btn=>{btn.onclick=async()=>{
  const g=groups()[parseInt(btn.dataset.invSave,10)];if(!g)return;
  const owned=parseInt($('skipsOwned-'+btn.dataset.invSave).value,10);
  if(isNaN(owned)||owned<0){alert('Owned must be 0 or more.');return}
  btn.disabled=true;
  try{const result=await window.DowntimeCentral.skipsInventorySet({type:g.type,sizeYards:g.sizeYards,owned:owned},version);applyResult(result);renderSettingsModal();render();message(g.sizeYards+' yard '+g.type+' — owned set to '+owned+'.');}catch(e){message(e.message||'Inventory could not be saved.',true)}finally{btn.disabled=false}
 }});
 document.querySelectorAll('[data-inv-repaired]').forEach(btn=>{btn.onclick=async()=>{
  const g=groups()[parseInt(btn.dataset.invRepaired,10)];if(!g)return;
  btn.disabled=true;
  try{const result=await window.DowntimeCentral.skipsMarkRepaired(g.type,g.sizeYards,version);applyResult(result);renderSettingsModal();render();message('One '+g.sizeYards+' yard '+g.type+' skip marked repaired — back in service.');}catch(e){message(e.message||'Skip could not be marked repaired.',true)}finally{btn.disabled=false}
 }});
 document.querySelectorAll('[data-inv-remove]').forEach(btn=>{btn.onclick=async()=>{
  const g=groups()[parseInt(btn.dataset.invRemove,10)];if(!g)return;
  if(!window.confirm('Remove the inventory row for '+g.sizeYards+' yard '+g.type+' (owned '+g.owned+')?'))return;
  btn.disabled=true;
  try{const result=await window.DowntimeCentral.skipsInventoryRemove(g.type,g.sizeYards,version);applyResult(result);renderSettingsModal();render();message('Inventory row for '+g.sizeYards+' yard '+g.type+' removed.');}catch(e){message(e.message||'Inventory row could not be removed.',true)}finally{btn.disabled=false}
 }});
}
// ---- SKIPS SETTINGS pop-up (point 3) — one body-level modal, shared by
// SKIPS and BOOKING. Reuses the GATELOG .gatelog-modal pattern verbatim
// (gatelog-app.css); no new CSS. Body-level so it is visible from either
// module even when the SKIPS workspace is hidden.
// Body scroll lock reflects whether EITHER modal is open (settings or the
// booking detail pop-up) — never blindly removed while the other is open.
function syncModalBodyClass(){
 const s=$('skipsSettingsModal');
 const d=$('bookingDetailModal');
 document.body.classList.toggle('gatelog-modal-open',!!((s&&!s.hidden)||d));
}
function ensureSettingsModal(){
 let modal=$('skipsSettingsModal');
 if(modal)return modal;
 modal=document.createElement('div');
 modal.className='gatelog-modal';
 modal.id='skipsSettingsModal';
 modal.hidden=true;
 modal.setAttribute('role','dialog');
 modal.setAttribute('aria-modal','true');
 modal.setAttribute('aria-labelledby','skipsSettingsModalTitle');
 modal.innerHTML='<div class="gatelog-modal-backdrop" data-settings-close></div>'
  +'<section class="gatelog-modal-window"><header class="gatelog-modal-head">'
  +'<div><div class="gatelog-eyebrow">WORKSITE PILOT</div><h2 id="skipsSettingsModalTitle">SKIPS SETTINGS</h2></div>'
  +'<button class="gatelog-modal-close" data-settings-close aria-label="Close">×</button></header>'
  +'<div id="skipsSettingsBody"></div></section>';
 document.body.appendChild(modal);
 modal.querySelectorAll('[data-settings-close]').forEach(b=>{b.onclick=()=>closeSettings()});
 return modal;
}
function renderSettingsModal(){
 ensureSettingsModal();
 const body=$('skipsSettingsBody');
 if(body)body.innerHTML=settingsBodyHtml(skipsRights());
 wireSettings(skipsRights());
}
async function openSettings(){
 if(!loaded){try{await load()}catch(e){/* load() already reports the failure */}}
 renderSettingsModal();
 const modal=ensureSettingsModal();
 modal.hidden=false;
 syncModalBodyClass();
 const closeBtn=modal.querySelector('.gatelog-modal-close');
 if(closeBtn)closeBtn.focus();
}
function closeSettings(){
 const modal=$('skipsSettingsModal');
 if(modal)modal.hidden=true;
 syncModalBodyClass();
}
document.addEventListener('keydown',e=>{
 if(e.key!=='Escape')return;
 const modal=$('skipsSettingsModal');
 // Settings closes first; stopImmediatePropagation so a booking detail
 // pop-up underneath is not closed by the same keypress.
 if(modal&&!modal.hidden){closeSettings();e.stopImmediatePropagation()}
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
 }catch(error){message(error.message||'Skips could not be loaded.',true);render();}
}
function open(){
 const disabled=window.YARDHUB_ACTIVE_COMPANY?.disabledModules;
 if(Array.isArray(disabled)&&disabled.map(v=>String(v).toUpperCase()).includes('SKIPS')){window.alert('SKIPS is disabled for this company by the platform administrator.');return}
 const hub=$('yardHub');if(!hub||hub.hidden)return;
 const show=()=>{ensureWorkspace();document.querySelectorAll('.yard-hub-inner>.yard-hero,.yard-hub-inner>.yard-modules-heading,.yard-hub-inner>.yard-grid,.yard-hub-inner>footer.yard-hub-footer').forEach(x=>x.hidden=true);$('skipsWorkspace').hidden=false;window.scrollTo({top:0,behavior:'instant'});return load().catch(e=>message(e.message,true))};
 if(typeof window.YARDHUB_OPEN_MODULE==='function')window.YARDHUB_OPEN_MODULE('skips',show).catch(()=>{});
 else show();
}
window.SKIPS={open,showHome,render,load,openSettings,closeSettings,summaryCounts,groups,rentedRows,filteredGroups,rights:skipsRights,bookingRights:bookingRights,setVersion:v=>{version=parseInt(v,10)||0},setTestState:o=>{if(o.inventory)inventory=o.inventory;if(o.bookings)bookings=o.bookings;if(o.settings)settings=o.settings;if(o.version!==undefined)version=parseInt(o.version,10)||0;if(o.view)view=o.view;if(o.sizeFilter)sizeFilter=o.sizeFilter;if(o.typeFilter)typeFilter=o.typeFilter;if(o.tileFilter)tileFilter=o.tileFilter;}};
})();

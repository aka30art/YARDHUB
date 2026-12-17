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

// BOOKING — skip hire bookings (WS PILOT / YARDHUB).
// Count-based model (4 Dec 2026 correction): skips are inventory COUNTS by
// size + type, never individual records. A booking reserves one unit of a
// size + type: available = owned − out of service − active bookings.
// BOOKING has its OWN customer list, fully separate from every other
// module: bank.bookings = { bookings: [Booking], customers: [Customer] }.
// Customer: {id, name, customerType: 'domestic'|'commercial', address,
// phone, email}. No road-licence fields in v1 — the booking form has none.
// Template: bulletin-board-app.js hero/KPI/register classes — zero new
// CSS classes, zero embedded style blocks.
// This file defines createSkipBooking ONCE: both entry points (SKIPS →
// AVAILABLE → BOOK, and BOOKING → New booking) reach it through the same
// form with the same validation, the same server action
// (bookings-create) and the same result. The shared manage actions
// (deliver / collect / cancel / edit / exchange) also live here and are
// called from both modules.
const $=id=>document.getElementById(id);
const pad2=n=>String(n).padStart(2,'0');
function todayISO(){const d=new Date();return d.getFullYear()+'-'+pad2(d.getMonth()+1)+'-'+pad2(d.getDate())}
function addDaysISO(dateStr,days){const d=new Date(dateStr+'T00:00:00Z');if(isNaN(d.getTime()))return todayISO();d.setUTCDate(d.getUTCDate()+days);return d.toISOString().slice(0,10)}
function daysBetween(fromStr,toStr){return Math.round((Date.parse(toStr+'T00:00:00Z')-Date.parse(fromStr+'T00:00:00Z'))/86400000)}
function isDateStr(v){return typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&!isNaN(Date.parse(v+'T00:00:00Z'))}
function fmtDate(v){if(!isDateStr(v))return '—';const d=new Date(v+'T00:00:00Z');return d.toLocaleDateString('en-GB',{day:'2-digit',month:'short'})}
function esc(value){return String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}
// OVERDUE is derived, never stored — same rule as the server helper and
// as skips-app.js: ON_HIRE past its hire end date, or BOOKED past its
// delivery date and past its end date.
function derivedOverdue(booking,today){const t=today||todayISO();const status=String(booking?.status||'').toUpperCase();const end=String(booking?.hireEndDate||'');
  if(!isDateStr(end))return {overdue:false,daysOverdue:0};
  const onHire=status==='ON_HIRE';
  const bookedPastDelivery=status==='BOOKED'&&isDateStr(String(booking.deliveryDate||''))&&String(booking.deliveryDate)<=t;
  if(!onHire&&!bookedPastDelivery)return {overdue:false,daysOverdue:0};
  const days=daysBetween(end,t);return days>0?{overdue:true,daysOverdue:days}:{overdue:false,daysOverdue:0}}
function displayStatus(booking,today){const d=derivedOverdue(booking,today);if(d.overdue)return 'OVERDUE';return String(booking?.status||'').toUpperCase()==='ON_HIRE'?'ON HIRE':String(booking?.status||'').toUpperCase()}
function daysLabel(booking,today){const t=today||todayISO();const d=derivedOverdue(booking,t);if(d.overdue)return d.daysOverdue+' day'+(d.daysOverdue===1?'':'s')+' overdue';const left=daysBetween(t,String(booking?.hireEndDate||''));if(left<0)return 'Due back '+fmtDate(booking.hireEndDate);if(left===0)return 'Due back today';return 'Due in '+left+' day'+(left===1?'':'s')}
// Booking rights are decided HERE, from the server-provided session user
// (window.DowntimeCentral.session.user) — NOT from the host page's global
// permission() (bulletin PR #30 lesson: a stale-cached host page hides
// rights the server grants). The server still enforces every write.
function sessionUser(){return window.DowntimeCentral?.session?.user||null}
function isBookingRoot(user){
 if(!user||typeof user!=='object')return false;
 if(['DEV','DEV1','ADMIN'].includes(String(user.rootsAuthority||'').toUpperCase()))return true;
 if(String(user.username||'').trim().toUpperCase()==='DEV')return true;
 return ['OWNER','DEVACC'].includes(String(user.tier||'').trim().toUpperCase());
}
function bookingRights(){
 const offline=window.YARDHUB_GITHUB_OFFLINE===true;
 const user=sessionUser();
 const hasPermissions=user&&typeof user==='object'&&user.yardRolePermissions&&typeof user.yardRolePermissions==='object';
 // Missing Booking row on an existing permissions object = OFF: unlike
 // Bulletin, no INPUT default is granted for the new rows.
 const booking=hasPermissions?(user.yardRolePermissions.Booking||{}):{};
 const root=isBookingRoot(user);
 return {view:root||booking.view===true,create:!offline&&(root||booking.enter===true),edit:!offline&&(root||booking.edit===true),manage:!offline&&(root||booking.manage===true),root:root,offline:offline};
}
function noticeText(){
 const rights=bookingRights(),user=sessionUser();
 const who=String(user?.displayName||user?.username||'DEV');
 if(rights.offline)return 'You are offline — you can look, but bookings and skip changes need a connection.';
 if(rights.root)return 'You are signed in as '+esc(who)+', but this tab could not confirm your BOOKING rights. Close this tab, open a fresh tab and sign in again.';
 return 'You can read bookings. Creating bookings needs BOOKING INPUT permission for your Worksite Role — ask your manager to set it in Departments.';
}
let lastBookingMessage={text:'',error:false};
function message(text,isError){lastBookingMessage={text:text||'',error:!!isError};const node=$('bookingMessage');if(!node)return;node.textContent=text||'';node.classList.toggle('error',!!isError);if(window.YardhubApex)window.YardhubApex.mirrorStatus(text,!!isError,node)}
function ensureWorkspace(){let host=$('bookingWorkspace');if(host)return host;const parent=document.querySelector('.yard-hub-inner');if(!parent)return null;host=document.createElement('section');host.id='bookingWorkspace';host.hidden=true;parent.insertBefore(host,parent.querySelector('.yard-hub-footer'));return host}
function showHome(){const host=$('bookingWorkspace');if(host)host.hidden=true;document.querySelectorAll('.yard-hub-inner>.yard-hero,.yard-hub-inner>.yard-modules-heading,.yard-hub-inner>.yard-grid,.yard-hub-inner>footer.yard-hub-footer').forEach(x=>x.hidden=false);window.dispatchEvent(new Event('yard-hub:shown'));window.scrollTo({top:0,behavior:'instant'})}

let bookings=[],customers=[],inventory=[],settings={types:[],sizes:[]},version=0,loaded=false;
let view='list',filter='UPCOMING',statusPop=null,search='',detailId=null,detailOpen=false,detailExpanded=false,createPrefill=null,createMode='pick',createOpen=false,editOpen=false,exchangeOpen=false,collectChoiceOpen=false; // F-B2: DAMAGED / FINE choice showing in the detail pop-up.
const FILTERS=['UPCOMING','ON HIRE','OVERDUE','COMPLETED','CANCELLED'];
function activeBookingsFor(sizeYards,type){
 return bookings.filter(b=>(String(b.status)==='BOOKED'||String(b.status)==='ON_HIRE')&&parseInt(b.sizeYards,10)===parseInt(sizeYards,10)&&String(b.type)===String(type));
}
function availableFor(sizeYards,type){
 const row=inventory.find(r=>parseInt(r.sizeYards,10)===parseInt(sizeYards,10)&&String(r.type)===String(type));
 if(!row)return 0;
 return Math.max(0,(parseInt(row.owned,10)||0)-(parseInt(row.outOfService,10)||0)-activeBookingsFor(sizeYards,type).length);
}
// Size + type combos with at least one unit available, for the pickers.
function availableCombos(){
 return inventory.map(row=>({sizeYards:parseInt(row.sizeYards,10)||0,type:String(row.type||''),available:availableFor(row.sizeYards,row.type)}))
  .filter(c=>c.available>0&&c.sizeYards>0&&c.type)
  .sort((a,b)=>a.sizeYards-b.sizeYards||String(a.type).localeCompare(String(b.type)));
}
function filterCounts(today){
 const c={UPCOMING:0,'ON HIRE':0,OVERDUE:0,COMPLETED:0,CANCELLED:0};
 bookings.forEach(b=>{const st=String(b.status||'').toUpperCase();const d=derivedOverdue(b,today);
  if(d.overdue)c.OVERDUE++;
  else if(st==='BOOKED')c.UPCOMING++;
  else if(st==='ON_HIRE')c['ON HIRE']++;
  else if(st==='COMPLETED')c.COMPLETED++;
  else if(st==='CANCELLED')c.CANCELLED++;});
 return c;
}
// Bookings in one status, sorted as the list sorts them. OVERDUE is
// derived, never stored (same rule as filterCounts). PAST is COMPLETED +
// CANCELLED together, newest first. The status pop-ups and the list both
// read from here, so a tile and its pop-up can never disagree.
function statusBookings(status,today){
 return bookings.filter(b=>{
  const st=String(b.status||'').toUpperCase();const d=derivedOverdue(b,today);
  let ok=false;
  if(status==='UPCOMING')ok=st==='BOOKED'&&!d.overdue;
  else if(status==='ON HIRE')ok=st==='ON_HIRE'&&!d.overdue;
  else if(status==='OVERDUE')ok=d.overdue;
  else if(status==='COMPLETED')ok=st==='COMPLETED';
  else if(status==='CANCELLED')ok=st==='CANCELLED';
  else if(status==='PAST')ok=st==='COMPLETED'||st==='CANCELLED';
  return ok;
 }).sort((a,b)=>{
  if(status==='COMPLETED')return String(b.collectedDate||b.updatedAt||'').localeCompare(String(a.collectedDate||a.updatedAt||''));
  if(status==='CANCELLED'||status==='PAST')return String(b.updatedAt||'').localeCompare(String(a.updatedAt||''));
  if(status==='OVERDUE')return daysBetween(String(b.hireEndDate||''),today)-daysBetween(String(a.hireEndDate||''),today);
  if(status==='ON HIRE')return String(a.hireEndDate||'').localeCompare(String(b.hireEndDate||''));
  return String(a.deliveryDate||'').localeCompare(String(b.deliveryDate||''));
 });
}
function shownBookings(today){
 const q=search.trim().toLowerCase();
 return statusBookings(filter,today).filter(b=>{
  if(!q)return true;
  return String(b.customerName||'').toLowerCase().includes(q)||String(b.sizeYards||'').includes(q)||String(b.type||'').toLowerCase().includes(q);
 });
}
function bookingById(id){return bookings.find(b=>String(b.id)===String(id))||null}
function customerById(id){return customers.find(c=>String(c.id)===String(id))||null}
// Server action results are FLAT (commitSkipsBookings in central-bank):
// {ok, version, inventory, settings, bookings, customers, ...extra} —
// never nested under result.skips / result.bookings. The only nested shape
// is get-state (payload.skips / payload.bookings), which load() parses
// directly and never passes through here.
function applyResult(result){
 if(!result||typeof result!=='object')return;
 if(Array.isArray(result.bookings))bookings=result.bookings;
 if(Array.isArray(result.customers))customers=result.customers;
 if(Array.isArray(result.inventory))inventory=result.inventory;
 if(result.settings&&typeof result.settings==='object')settings=result.settings;
 if(parseInt(result.version,10))version=parseInt(result.version,10);
}
// ---- THE shared booking flow: defined once, called from both entry points.
async function createSkipBooking(input){
 const rights=bookingRights();
 if(rights.offline)throw new Error("You're offline — saving a booking needs a connection. Nothing was saved.");
 if(!rights.create)throw new Error('BOOKING INPUT permission is required to create a booking.');
 const sizeYards=parseInt(input.sizeYards,10);
 const type=String(input.type||'').trim();
 if(!sizeYards||!type)throw new Error('Choose a size of skip first.');
 if(availableFor(sizeYards,type)<=0)throw new Error('No '+sizeYards+' yard '+type+' skips available.');
 // Customer: either an existing BOOKING customer, or a new one entered in
 // the form (sent as newCustomer; the server saves it to the BOOKING
 // customer list on the same write as the booking).
 let customerId=null;
 if(input.customerId){
  const c=customerById(input.customerId);
  if(!c)throw new Error('Choose a customer from the booking customer list.');
  customerId=c.id;
 }else if(input.newCustomer){
  const nc=input.newCustomer;
  if(!String(nc.name||'').trim())throw new Error('Enter the customer name.');
  if(!['domestic','commercial'].includes(String(nc.customerType||'').toLowerCase()))throw new Error('Choose domestic or commercial for the customer type.');
  if(!String(nc.address||'').trim())throw new Error('Enter the customer address.');
  if(!String(nc.phone||'').trim()||!String(nc.email||'').trim())throw new Error('Phone and email are required.');
 }else{
  throw new Error('Choose a customer, or enter a new customer.');
 }
 const customerName=String(input.customerName||'').trim();
 const customerType=String(input.customerType||'').toLowerCase();
 const address=String(input.address||'').trim();
 const phone=String(input.phone||'').trim();
 const email=String(input.email||'').trim();
 const placementInstructions=String(input.placementInstructions||'').trim();
 if(!customerName)throw new Error('Enter the customer name.');
 if(!['domestic','commercial'].includes(customerType))throw new Error('Choose domestic or commercial for the customer type.');
 if(!address)throw new Error('Enter the customer address.');
 if(!phone||!email)throw new Error('Phone and email are required.');
 if(!/@/.test(email))throw new Error('Enter a valid email address.');
 if(!placementInstructions)throw new Error('Enter the placement instructions.');
 const today=todayISO();
 if(!isDateStr(input.deliveryDate)||!isDateStr(input.hireEndDate))throw new Error('Delivery date and hire end date must both be valid dates.');
 if(daysBetween(String(input.deliveryDate),String(input.hireEndDate))<1)throw new Error('End date must be after delivery date.');
 if(String(input.deliveryDate)<today&&!(rights.manage&&daysBetween(String(input.deliveryDate),today)<=7))throw new Error('Delivery date cannot be in the past.');
 const di=input.deliveryInstructions||{};
 const deliveryInstructions={};
 if(String(di.accessRestrictions||'').trim())deliveryInstructions.accessRestrictions=String(di.accessRestrictions).trim();
 if(String(di.accessInstructions||'').trim())deliveryInstructions.accessInstructions=String(di.accessInstructions).trim();
 if(String(di.deliveryLocation||'').trim())deliveryInstructions.deliveryLocation=String(di.deliveryLocation).trim();
 const payload={customerId:customerId,newCustomer:input.newCustomer||null,customerName:customerName,customerType:customerType,address:address,
  wasteType:String(input.wasteType||'').trim(),sizeYards:sizeYards,type:type,
  deliveryDate:String(input.deliveryDate),hireEndDate:String(input.hireEndDate),
  phone:phone,email:email,deliveryInstructions:deliveryInstructions,
  placementInstructions:placementInstructions,siteName:String(input.siteName||'').trim()};
 const result=await window.DowntimeCentral.bookingCreate(payload,version);
 applyResult(result);
 return result.booking||null;
}
async function markDelivered(bookingId){
 const rights=bookingRights();
 if(rights.offline)throw new Error("You're offline — marking delivered needs a connection. Nothing was saved.");
 if(!rights.create)throw new Error('BOOKING INPUT permission is required to mark a booking delivered.');
 const result=await window.DowntimeCentral.bookingMarkDelivered(bookingId,version);applyResult(result);return result.booking||null;
}
async function markCollected(bookingId,damaged){
 const rights=bookingRights();
 if(rights.offline)throw new Error("You're offline — marking collected needs a connection. Nothing was saved.");
 if(!rights.create)throw new Error('BOOKING INPUT permission is required to mark a booking collected.');
 const result=await window.DowntimeCentral.bookingMarkCollected(bookingId,damaged===true,version);applyResult(result);return result.booking||null;
}
async function cancelBooking(bookingId,reason){
 const rights=bookingRights();
 if(rights.offline)throw new Error("You're offline — cancelling needs a connection. Nothing was saved.");
 if(!rights.edit)throw new Error('BOOKING EDIT permission is required to cancel a booking.');
 if(!String(reason||'').trim())throw new Error('Type a reason for the cancellation.');
 const result=await window.DowntimeCentral.bookingCancel(bookingId,String(reason).trim(),version);applyResult(result);return result.booking||null;
}
async function updateBooking(bookingId,patch){
 const rights=bookingRights();
 if(rights.offline)throw new Error("You're offline — editing needs a connection. Nothing was saved.");
 if(!rights.edit)throw new Error('BOOKING EDIT permission is required to edit a booking.');
 const result=await window.DowntimeCentral.bookingUpdate({bookingId:bookingId,...patch},version);applyResult(result);return result.booking||null;
}
// Permanent removal: BOOKING MANAGE only (stricter than cancel /
// exchange, which allow EDIT — a delete cannot be undone). The server
// enforces the same gate, the typed customer-name confirmation, and
// refuses ACTIVE bookings with 409. Deleting a booking never deletes
// its customer record.
async function deleteBooking(bookingId,confirmation){
 const rights=bookingRights();
 if(rights.offline)throw new Error("You're offline — permanently removing a booking needs a connection. Nothing was removed.");
 if(!rights.manage)throw new Error('BOOKING MANAGE permission is required to permanently remove a booking.');
 const result=await window.DowntimeCentral.bookingDelete(bookingId,confirmation,version);applyResult(result);return result.deletedBookingId||bookingId;
}
async function exchangeBooking(bookingId,exchange){
 const rights=bookingRights();
 if(rights.offline)throw new Error("You're offline — exchanging needs a connection. Nothing was saved.");
 if(!rights.edit)throw new Error('BOOKING EDIT permission is required to exchange a booking.');
 const result=await window.DowntimeCentral.bookingExchange({bookingId:bookingId,...exchange},version);applyResult(result);return result.booking||null;
}
// One entry point for the form, from either module. prefill is
// {sizeYards, type} when opened from AVAILABLE (size + type pre-filled and
// locked), or null when opened from BOOKING → New booking.
let bookingModalHistoryPushed=false;
function bookingModalHistoryPush(){if(bookingModalHistoryPushed)return;if(window.YARDHUB_MODAL_HISTORY){window.YARDHUB_MODAL_HISTORY.push();bookingModalHistoryPushed=true}}
function bookingModalHistoryBack(){if(!bookingModalHistoryPushed)return;bookingModalHistoryPushed=false;if(window.YARDHUB_MODAL_HISTORY)window.YARDHUB_MODAL_HISTORY.back()}
function openCreate(prefill){
 createPrefill=prefill&&parseInt(prefill.sizeYards,10)&&String(prefill.type||'').trim()?{sizeYards:parseInt(prefill.sizeYards,10),type:String(prefill.type).trim()}:null;
 createMode='pick';createOpen=true;view='list';editOpen=false;exchangeOpen=false;bookingModalHistoryPush();render();
 const el=$('bookingCustomer');if(el)el.focus();
}
function closeCreate(){
 createOpen=false;bookingModalHistoryBack();render();
}
// List rows are tiles (point 4), reusing .gatelog-customer-card — the same
// card style as the catalogue and settings rows. The whole tile is
// tappable; Enter/Space on the tile opens it too. Same content as before.
function bookingRow(b,today){
 const d=derivedOverdue(b,today);const st=displayStatus(b,today);
 return '<article class="gatelog-customer-card booking-tile" data-booking="'+esc(b.id)+'">'
  +'<div class="gatelog-customer-card-main"><strong>'+esc(b.customerName||'')+'</strong><span>'+b.sizeYards+' yard '+esc(b.type||'')+'</span>'
  +'<span>'+fmtDate(b.deliveryDate)+' → '+fmtDate(b.hireEndDate)+' · '+esc(daysLabel(b,today))+'</span></div>'
  +'<div><span>'+st+'</span>'
  +'<button type="button" data-booking-open="'+esc(b.id)+'" aria-label="Open booking for '+esc(b.customerName||'')+'">Open</button></div></article>';
}
function heroHtml(){
 // BOOKING has no settings of its own: the menu entry opens the SKIPS
 // settings pop-up (point 3), gated on SKIPS MANAGE — false when the
 // SKIPS script is absent.
 const skipsManage=!!(window.SKIPS&&typeof window.SKIPS.rights==='function'&&window.SKIPS.rights().manage);
 return '<header class="gatelog-hero">'
  +'<div class="gatelog-hero-decor" aria-hidden="true"><div class="gatelog-hero-grid"></div><div class="gatelog-hero-stripe"></div></div>'
  +'<div class="gatelog-hero-top">'
  +'<div class="gatelog-brand"><div class="gatelog-brand-name">WS PILOT</div><div class="gatelog-brand-rule"></div><div class="gatelog-session-label ws-head-person">HUB AUTHENTICATED AS<strong id="bookingSessionUser">—</strong></div></div>'
  +'<div class="gatelog-hero-actions">'
  +'<button class="gatelog-hero-icon" id="bookingRefresh" type="button" data-yardhub-refresh aria-label="Refresh WS PILOT data" title="Refresh WS PILOT data"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 11a8 8 0 0 0-14.9-3.9M4.5 3.5V7.5h4"/><path d="M4 13a8 8 0 0 0 14.9 3.9M19.5 20.5v-4h-4"/></svg><span class="ws-head-word" aria-hidden="true">REFRESH</span></button>'
  +'<details class="gatelog-main-menu" id="bookingMainMenu"><summary class="gatelog-hero-icon gatelog-main-menu-trigger" aria-label="Open BOOKING main menu" title="BOOKING Main Menu"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6h16M4 12h16M4 18h16"/></svg><span class="ws-head-word" aria-hidden="true">MENU</span></summary>'
  +'<nav class="gatelog-main-menu-panel" aria-label="BOOKING Main Menu">'+(skipsManage?'<button id="bookingMenuSettings" type="button">⚙ &nbsp; SETTINGS</button>':'')+'<button id="bookingMenuPast" type="button">◷ &nbsp; PAST BOOKINGS</button><button id="bookingMenuRefresh" type="button">↻ &nbsp; REFRESH</button><button id="bookingMenuHome" type="button">⌂ &nbsp; HOME</button></nav></details>'
  +'<button class="gatelog-hero-icon" id="bookingHome" type="button" aria-label="Return to WS PILOT" title="Return to WS PILOT"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m3.5 10 8.5-7 8.5 7v10.5h-6v-7h-5v7h-6z"/></svg><span class="ws-head-word" aria-hidden="true">HOME</span></button>'
  +'</div></div>'
  +'<div class="gatelog-hero-title"><h1><span class="gatelog-title-slash">/</span><span class="gatelog-title-main">BOOK</span><span class="gatelog-title-light">ING</span></h1><p>SKIP HIRE BOOKINGS · CUSTOMERS, DATES AND COLLECTION</p></div>'
  +'</header>';
}
function render(){
 const host=ensureWorkspace();if(!host)return;
 const rights=bookingRights();const today=todayISO();
 // The main page shows active bookings only now (past bookings live in
 // the BOOKING menu — MENU → PAST BOOKINGS) — a stale
 // COMPLETED/CANCELLED filter falls back to UPCOMING rather than
 // showing an empty list.
 if(filter!=='UPCOMING'&&filter!=='ON HIRE'&&filter!=='OVERDUE')filter='UPCOMING';
 const counts=filterCounts(today);
 const shown=shownBookings(today);
 const detail=detailId?bookingById(detailId):null;
 const skipsDisabled=Array.isArray(window.YARDHUB_ACTIVE_COMPANY?.disabledModules)&&window.YARDHUB_ACTIVE_COMPANY.disabledModules.map(v=>String(v).toUpperCase()).includes('SKIPS');
 // OVERDUE stat turns red when > 0. No new CSS class exists for it, so the
 // red uses an inline style in the existing danger palette (#ff9d8f, as
 // used for danger buttons in the shared stylesheet); inline style wins
 // the cascade outright, so it renders.
 const overdueStrong=counts.OVERDUE>0?'<strong style="color:#ff9d8f">'+counts.OVERDUE+'</strong>':'<strong>'+counts.OVERDUE+'</strong>';
 host.innerHTML='<div class="gatelog-screen booking-screen">'
  +heroHtml()
  // Round 5 (5 Dec 2026): one row of three tiles — UPCOMING, ON HIRE,
  // OVERDUE. The COMPLETED tile is gone (completed bookings live in
  // the BOOKING menu — MENU → PAST BOOKINGS). The inline 3-column grid wins
  // outright over the shared 2-column rule (.gatelog-kpis in
  // gatelog-app.css); each tile is min-width:0, so three fit a phone
  // width in one row. The three that remain are still buttons opening
  // their status pop-ups.
  +'<div class="gatelog-toolbar booking-stats"><div class="gatelog-kpis" style="grid-template-columns:repeat(3,minmax(0,1fr))">'
  +'<button type="button" class="gatelog-kpi" data-booking-tile="UPCOMING" aria-label="Show upcoming bookings"><strong>'+counts.UPCOMING+'</strong><span>UPCOMING</span><small class="apex-kpi-view">View ›</small></button>'
  +'<button type="button" class="gatelog-kpi" data-booking-tile="ON HIRE" aria-label="Show bookings on hire"><strong>'+counts['ON HIRE']+'</strong><span>ON HIRE</span><small class="apex-kpi-view">View ›</small></button>'
  +'<button type="button" class="gatelog-kpi" data-booking-tile="OVERDUE" aria-label="Show overdue bookings">'+overdueStrong+'<span>OVERDUE</span><small class="apex-kpi-view">View ›</small></button>'
  +'</div></div>'
  +(rights.offline?'<div class="gatelog-message" role="status">You\'re offline — you can look, but bookings and skip changes need a connection.</div>':'')
  +(rights.create?'<div class="gatelog-toolbar-actions booking-main-actions"><button type="button" class="gatelog-action gatelog-action-primary" id="bookingNewBtn">＋ NEW BOOKING</button></div>':'')
  +'<div class="gatelog-toolbar-actions booking-main-actions"><button type="button" class="gatelog-action" id="bookingPastBtn">◷ PAST BOOKINGS</button></div>'
  +'<div id="bookingMessage" class="gatelog-message" role="status"></div>'
  +listHtml(rights,counts,shown,today)
  +(detailOpen&&detail?detailModalHtml(detail,rights,today):'')
  +(statusPop?statusModalHtml(statusPop,rights,today):'')
  +(createOpen?createFormHtml(rights,skipsDisabled,today):'')
  +'</div>';
 syncModalBodyClass();
 if(lastBookingMessage.text){const mn=$('bookingMessage');if(mn){mn.textContent=lastBookingMessage.text;mn.classList.toggle('error',lastBookingMessage.error)}}
 $('bookingHome').onclick=showHome;
 const menu=$('bookingMainMenu');
 const menuSettings=$('bookingMenuSettings');
 if(menuSettings)menuSettings.onclick=()=>{if(menu)menu.open=false;if(window.SKIPS&&typeof window.SKIPS.openSettings==='function')window.SKIPS.openSettings()};
 const menuPast=$('bookingMenuPast');
 if(menuPast)menuPast.onclick=()=>{if(menu)menu.open=false;openStatusPop('PAST')};
 const menuRefresh=$('bookingMenuRefresh');
 if(menuRefresh)menuRefresh.onclick=()=>{if(menu)menu.open=false;load().catch(e=>message(e.message||'Bookings could not be refreshed.',true))};
 const menuHome=$('bookingMenuHome');
 if(menuHome)menuHome.onclick=()=>{if(menu)menu.open=false;showHome()};
 const sessionUserEl=$('bookingSessionUser');
 if(sessionUserEl){const s=window.DowntimeCentral?.session;sessionUserEl.textContent=String(s?.user?.displayName||s?.user?.username||s?.username||s?.name||'—').toUpperCase()}
 $('bookingRefresh').onclick=()=>{load().catch(e=>message(e.message||'Bookings could not be refreshed.',true))};
 const newBtn=$('bookingNewBtn');if(newBtn)newBtn.onclick=()=>openCreate(null);
 const pastBtn=$('bookingPastBtn');if(pastBtn)pastBtn.onclick=()=>openStatusPop('PAST');
 host.querySelectorAll('[data-booking-tile]').forEach(tile=>{tile.onclick=()=>openStatusPop(tile.dataset.bookingTile)});
 host.querySelectorAll('[data-booking-filter]').forEach(btn=>{btn.onclick=()=>{filter=btn.dataset.bookingFilter;view='list';render()}});
 host.querySelectorAll('[data-booking-open]').forEach(btn=>{btn.onclick=()=>{openDetail(btn.dataset.bookingOpen)}});
 host.querySelectorAll('.booking-tile').forEach(tile=>{tile.addEventListener('click',e=>{if(e.target.closest('[data-booking-open]'))return;openDetail(tile.dataset.booking)});/* keyboard/AT use the Open button; tile click is touch convenience only */});
 host.querySelectorAll('[data-status-close]').forEach(b=>{b.onclick=()=>closeStatusPop()});
 const searchEl=$('bookingSearch');if(searchEl)searchEl.oninput=()=>{search=searchEl.value;const rows=$('bookingList');if(rows){const t=todayISO();rows.innerHTML=shownBookings(t).map(b=>bookingRow(b,t)).join('')||'<div class="gatelog-empty" role="status">No bookings match that search.</div>'}};
 wireCreateForm(rights,today);
 wireDetailForm(detail,rights,today);
}
function listHtml(rights,counts,shown,today){
 // Completed / Cancelled chips sit behind a collapsed-by-default toggle:
 // the day-to-day list is Upcoming / On hire / Overdue unless past
 // bookings are opened. The Overdue chip turns red when > 0 (same inline
 // danger-palette style as the stat tile).
 const mainChips=['UPCOMING','ON HIRE','OVERDUE'].map(f=>{
  const red=f==='OVERDUE'&&counts.OVERDUE>0?';color:#ff9d8f':'';
  return '<button type="button" class="gatelog-period-tab'+(filter===f?' is-active':'')+'" data-booking-filter="'+f+'" aria-pressed="'+(filter===f)+'" style="flex:1 1 0;min-width:0;padding:9px 4px;white-space:nowrap'+red+'">'+f+' ('+counts[f]+')</button>'}).join('');
 const activeCount=counts.UPCOMING+counts['ON HIRE']+counts.OVERDUE;
 const empty={UPCOMING:'No upcoming bookings.','ON HIRE':'Nothing on hire.','OVERDUE':'Nothing overdue — good.'}[filter]||'No bookings.';
 return '<section class="gatelog-register"><div class="gatelog-register-heading"><h2>BOOKINGS</h2><span class="gatelog-muted">'+today+' · '+activeCount+' ACTIVE BOOKING'+(activeCount===1?'':'S')+'</span></div>'
  // Round 5 (5 Dec 2026): the three filter buttons sit in one row —
  // flex-wrap:nowrap on the container (see the per-button flex below).
  // Same counts, same yellow active state.
  +'<div class="gatelog-register-body"><div class="gatelog-filters gatelog-chip-row" style="flex-wrap:nowrap;overflow-x:auto" role="group" aria-label="Filter bookings by status">'+mainChips+'</div>'
  +'<div class="field"><label for="bookingSearch">Search</label><input id="bookingSearch" type="search" placeholder="Customer name, size or type" value="'+esc(search)+'"></div>'
  +(rights.view?'':'<div class="gatelog-message" role="note">'+noticeText()+'</div>')
  +'<div class="gatelog-list" id="bookingList">'+(shown.length?shown.map(b=>bookingRow(b,today)).join(''):'<div class="gatelog-empty" role="status">'+empty+'</div>')+'</div>'
  +'</div></section>';
}
function createFormHtml(rights,skipsDisabled,today){
 const combos=availableCombos();
 // Field order is the user's spec, exactly: customer picker → full name →
 // customer type → address → waste (optional) → size → time period →
 // phone + email → delivery instructions (optional) → placement
 // instructions → site name (optional). Required = everything not marked
 // optional. No other fields exist on this form.
 const customerOptions=customers.map(c=>'<option value="'+esc(c.id)+'">'+esc(c.name)+'</option>').join('');
 let sizeOptions='';
 if(createPrefill){
  const avail=availableFor(createPrefill.sizeYards,createPrefill.type);
  sizeOptions='<option value="'+createPrefill.sizeYards+'|'+esc(createPrefill.type)+'" selected>'+createPrefill.sizeYards+' yard '+esc(createPrefill.type)+' — '+avail+' available (locked)</option>';
 }else{
  sizeOptions=combos.map(c=>'<option value="'+c.sizeYards+'|'+esc(c.type)+'">'+c.sizeYards+' yard '+esc(c.type)+' — '+c.available+' available</option>').join('');
 }
 // Round 4 (5 Dec 2026): the form opens in a .gatelog-modal pop-up over
 // the BOOKING list (like the detail pop-up) — NOT as a full page on top
 // of the list. The modal is rendered inside the booking screen, like
 // the detail modal, so the same cascade applies. The fields are split
 // into NECESSARY first, then OPTIONAL — never mixed. The NECESSARY
 // section holds, in the user's specified order: customer, name, type,
 // address, size, time period, phone, email, access restrictions,
 // access instructions, placement instructions. The OPTIONAL section
 // holds, in specified order: estimated waste, delivery location, site
 // name. Delivery location is the only optional part of Delivery
 // Instructions — the other two access fields sit in NECESSARY.
 return '<div class="gatelog-modal yardhub-modal-shell" id="bookingCreateModal" role="dialog" aria-modal="true" aria-labelledby="bookingCreateModalTitle">'
  +'<div class="gatelog-modal-backdrop" data-create-close></div>'
  +'<section class="gatelog-modal-window"><header class="gatelog-modal-head">'
  +'<div><div class="gatelog-eyebrow">WORKSITE PILOT</div><h2 id="bookingCreateModalTitle">NEW BOOKING</h2></div>'
  +'<button class="gatelog-modal-close" data-create-close aria-label="Close">×</button></header>'
  +'<p class="gatelog-modal-intro">'+(createPrefill?createPrefill.sizeYards+' yard '+esc(createPrefill.type)+' is locked for this booking':'Pick a size with availability')+'</p>'
  +'<div id="bookingCreateMessage" class="gatelog-message" role="status"></div>'
  +(skipsDisabled?'<div class="gatelog-message" role="note">SKIP MANAGEMENT is disabled — no skips can be booked.</div>':'')
  +(!customers.length?'<div class="gatelog-message" role="note">No booking customers yet — enter a new customer below and they will be saved to the booking customer list.</div>':'')
  +((!settings.types.length||!settings.sizes.length)?'<div class="gatelog-message" role="note">No skip types or sizes set yet — add them in SKIP MANAGEMENT → MENU → SETTINGS.</div>':'')
  +'<h3>NECESSARY</h3>'
  +'<div class="field"><label for="bookingCustomer">Customer<span class="yardhub-required-tag">REQUIRED</span></label><select id="bookingCustomer"><option value="">Choose a customer</option>'+customerOptions+'<option value="__new__">— Enter a new customer —</option></select></div>'
  +'<div class="field"><label for="bookingName">Full Name / Company name<span class="yardhub-required-tag">REQUIRED</span></label><input id="bookingName" maxlength="120" placeholder="Customer name"></div>'
  +'<div class="field"><label for="bookingCustomerType">Customer type<span class="yardhub-required-tag">REQUIRED</span></label><select id="bookingCustomerType"><option value="">Choose domestic or commercial</option><option value="domestic">Domestic</option><option value="commercial">Commercial</option></select></div>'
  +'<div class="field"><label for="bookingAddress">Address<span class="yardhub-required-tag">REQUIRED</span></label><input id="bookingAddress" maxlength="300" placeholder="Customer address"></div>'
  +'<div class="field"><label for="bookingSize">Size of skip<span class="yardhub-required-tag">REQUIRED</span></label><select id="bookingSize"'+(createPrefill?' disabled':'')+'>'+(sizeOptions||'<option value="">'+((!settings.types.length||!settings.sizes.length)?'No skip types or sizes set yet — add them in SKIP MANAGEMENT → MENU → SETTINGS':'No skips available — set inventory in SKIP MANAGEMENT → MENU → SETTINGS')+'</option>')+'</select></div>'
  +'<div class="field"><label for="bookingDeliveryDate">Time period — Delivery date<span class="yardhub-required-tag">REQUIRED</span></label><input id="bookingDeliveryDate" type="date" value="'+today+'"></div><p class="gatelog-form-note">The hire end date is set 14 days after the delivery date. Change the delivery date and the end date moves with it.</p>'
  +'<div class="field"><label for="bookingHireEndDate">Time period — Hire end date<span class="yardhub-required-tag">REQUIRED</span></label><input id="bookingHireEndDate" type="date" value="'+addDaysISO(today,14)+'"></div>'
  +'<div class="field"><label for="bookingPhone">Phone number<span class="yardhub-required-tag">REQUIRED</span></label><input id="bookingPhone" type="tel" maxlength="30" placeholder="Phone"></div>'
  +'<div class="field"><label for="bookingEmail">Email<span class="yardhub-required-tag">REQUIRED</span></label><input id="bookingEmail" type="email" maxlength="120" placeholder="Email"></div>'
  +'<h3>Delivery Instructions</h3>'
  +'<div class="field"><label for="bookingAccessRestrictions">Access restrictions<span class="yardhub-required-tag">REQUIRED</span></label><input id="bookingAccessRestrictions" maxlength="300" placeholder="e.g. No access before 8am"></div>'
  +'<div class="field"><label for="bookingAccessInstructions">Access instructions<span class="yardhub-required-tag">REQUIRED</span></label><input id="bookingAccessInstructions" maxlength="300" placeholder="e.g. Through the side gate"></div>'
  +'<div class="field"><label for="bookingPlacement">Placement instructions<span class="yardhub-required-tag">REQUIRED</span></label><textarea id="bookingPlacement" maxlength="500" rows="3" placeholder="Where the skip should sit"></textarea></div>'
  +'<h3>OPTIONAL</h3>'
  +'<div class="field"><label for="bookingWaste">Estimated type of Waste (optional)</label><input id="bookingWaste" maxlength="200" placeholder="Estimated waste type"></div>'
  +'<div class="field"><label for="bookingDeliveryLocation">Delivery location (optional)</label><input id="bookingDeliveryLocation" maxlength="300" placeholder="e.g. Front drive, left side"></div>'
  +'<div class="field"><label for="bookingSiteName">Site name (optional)</label><input id="bookingSiteName" maxlength="200" placeholder="Site name"></div>'
  +'<div class="gatelog-form-actions"><button type="button" id="bookingCreateCancel">CANCEL</button><button type="button" class="gatelog-action gatelog-action-primary" id="bookingCreateBtn">SAVE BOOKING</button></div>'
  +'</section></div>';
}

function wireCreateForm(rights,today){
 const cancel=$('bookingCreateCancel');if(cancel)cancel.onclick=()=>closeCreate();
 document.querySelectorAll('[data-create-close]').forEach(x=>{x.onclick=()=>closeCreate()});
 const deliveryEl=$('bookingDeliveryDate'),endEl=$('bookingHireEndDate');
 if(deliveryEl&&endEl)deliveryEl.onchange=()=>{if(isDateStr(deliveryEl.value))endEl.value=addDaysISO(deliveryEl.value,14)};
 const customerEl=$('bookingCustomer');
 if(customerEl)customerEl.onchange=()=>{
  // Picking an existing customer prefills the same fields a new customer
  // would fill in by hand. The prefilled values stay editable: they are
  // the booking's snapshot, and the customer record itself is unchanged.
  const value=customerEl.value;
  const nameEl=$('bookingName'),typeEl=$('bookingCustomerType'),addrEl=$('bookingAddress'),phoneEl=$('bookingPhone'),emailEl=$('bookingEmail');
  if(value==='__new__'){createMode='new';if(nameEl)nameEl.value='';if(typeEl)typeEl.value='';if(addrEl)addrEl.value='';if(phoneEl)phoneEl.value='';if(emailEl)emailEl.value='';if(nameEl)nameEl.focus();return}
  createMode='pick';
  const c=value?customerById(value):null;
  if(c){if(nameEl&&!nameEl.value.trim())nameEl.value=c.name||'';if(typeEl&&!typeEl.value)typeEl.value=String(c.customerType||'').toLowerCase();if(addrEl&&!addrEl.value.trim())addrEl.value=c.address||'';if(phoneEl&&!phoneEl.value.trim())phoneEl.value=c.phone||'';if(emailEl&&!emailEl.value.trim())emailEl.value=c.email||''}
 };
 const btn=$('bookingCreateBtn');if(!btn)return;
 btn.onclick=async()=>{
  if(!rights.create){window.yardhubAlert(window.YARDHUB_WORDING.BOOKING_INPUT);return}
  const sizeVal=$('bookingSize').value;
  const sizeParts=String(sizeVal||'').split('|');
  const name=String($('bookingName').value||'').trim();
  const customerType=String($('bookingCustomerType').value||'').toLowerCase();
  const address=String($('bookingAddress').value||'').trim();
  const phone=String($('bookingPhone').value||'').trim();
  const email=String($('bookingEmail').value||'').trim();
  const input={
   customerId:createMode==='pick'?String($('bookingCustomer').value||''):null,
   newCustomer:createMode==='new'?{name:name,customerType:customerType,address:address,phone:phone,email:email}:null,
   customerName:name,customerType:customerType,address:address,
   wasteType:String($('bookingWaste').value||'').trim(),
   sizeYards:parseInt(sizeParts[0],10),type:String(sizeParts[1]||'').trim(),
   deliveryDate:$('bookingDeliveryDate').value,hireEndDate:$('bookingHireEndDate').value,
   phone:phone,email:email,
   deliveryInstructions:{accessRestrictions:$('bookingAccessRestrictions').value.trim(),accessInstructions:$('bookingAccessInstructions').value.trim(),deliveryLocation:$('bookingDeliveryLocation').value.trim()},
   placementInstructions:$('bookingPlacement').value.trim(),
   siteName:$('bookingSiteName').value.trim()
  };
  const fail=(msg,elId)=>{const cm=$('bookingCreateMessage');if(cm){cm.textContent=msg;cm.classList.add('error')}const el=elId?$(elId):null;if(el)el.focus();return};
  if(createMode==='pick'&&!input.customerId)return fail('Choose a customer, or enter a new customer.','bookingCustomer');
  if(!name)return fail('Enter the full name or company name.','bookingName');
  if(!customerType)return fail('Choose domestic or commercial.','bookingCustomerType');
  if(!address)return fail('Enter the address.','bookingAddress');
  if(!sizeVal)return fail('Choose a size of skip.','bookingSize');
  if(!input.deliveryDate||!input.hireEndDate)return fail('Enter the delivery date and the hire end date.','bookingDeliveryDate');
  if(!phone)return fail('Enter a phone number.','bookingPhone');
  if(!email)return fail('Enter an email address.','bookingEmail');
  if(!input.deliveryInstructions.accessRestrictions)return fail('Enter any access restrictions — or write “None”.','bookingAccessRestrictions');
  if(!input.deliveryInstructions.accessInstructions)return fail('Enter the access instructions — or write “None”.','bookingAccessInstructions');
  if(!input.placementInstructions)return fail('Enter the placement instructions.','bookingPlacement');
  btn.disabled=true;
  try{
   // One shared flow for both entry points. On validation failure the
   // form is NOT re-rendered, so everything entered stays in place.
   const booking=await createSkipBooking(input);
   createOpen=false;view='list';
   message(booking?'Booking saved — '+booking.sizeYards+' yard '+booking.type+' booked until '+fmtDate(booking.hireEndDate)+'.':'Booking saved.');
   openDetail(booking?booking.id:null);
  }catch(error){message(error.message||'Booking could not be saved.',true);const cm=$('bookingCreateMessage');if(cm){cm.textContent=error.message||'Booking could not be saved.';cm.classList.add('error')}}
  finally{btn.disabled=false}
 };
}
// Booking detail as a modal pop-up (point 4), same .gatelog-modal pattern
// as the settings pop-up. The old inline detail view is gone: render()
// always shows the list, and this modal is appended when detailOpen.
// Summary tiles first (always visible); the rest only when expanded —
// omit a tile when its value is empty. Customer type has no tile of its
// own in the spec split, so it stays as a small line under CUSTOMER (it
// was shown in the old detail card and is not dropped).
function detailModalHtml(b,rights,today){
 const st=displayStatus(b,today);
 const status=String(b.status||'').toUpperCase();
 const di=b.deliveryInstructions||{};
 const linkedFrom=b.exchangeFromBookingId?bookingById(b.exchangeFromBookingId):null;
 const linkedTo=b.exchangeToBookingId?bookingById(b.exchangeToBookingId):null;
 let actions='';
 if(status==='BOOKED'&&rights.create)actions+='<button type="button" class="gatelog-action" data-booking-deliver="'+esc(b.id)+'">MARK DELIVERED</button>';
 // Collect is offered ON_HIRE, and on a BOOKED booking only once its
 // delivery date has passed (DESIGN §4.3: the skip was never delivered —
 // completing it directly is allowed, sparingly). The server enforces the
 // same rule; an upcoming BOOKED booking has no Collect button.
 const pastDelivery=status==='BOOKED'&&isDateStr(String(b.deliveryDate||''))&&String(b.deliveryDate)<=today;
 if((status==='ON_HIRE'||pastDelivery)&&rights.create)actions+='<button type="button" class="gatelog-action gatelog-action-primary" data-booking-collect="'+esc(b.id)+'">MARK COLLECTED</button>';
 if(status==='BOOKED'&&rights.edit)actions+='<button type="button" class="gatelog-action" data-booking-cancel="'+esc(b.id)+'">CANCEL BOOKING</button>';
 if(status==='ON_HIRE'&&rights.edit)actions+='<button type="button" class="gatelog-action" data-booking-exchange="'+esc(b.id)+'">EXCHANGE</button>';
 if(rights.edit&&(status==='BOOKED'||status==='ON_HIRE'))actions+='<button type="button" class="gatelog-action" data-booking-edit="'+esc(b.id)+'">EDIT DATES / DETAILS</button>';
 // Permanent removal is offered ONLY for past bookings (COMPLETED /
 // CANCELLED) with BOOKING MANAGE. An ACTIVE booking never shows this
 // button — and the server refuses it with 409 if asked anyway. F-B8: it
 // renders on its own row below the safe actions, with the shared
 // .gatelog-modal-window .danger style (gatelog-app.css, Batch 1).
 let deleteAction='';
 if((status==='COMPLETED'||status==='CANCELLED')&&rights.manage)deleteAction='<button type="button" class="gatelog-action danger" style="width:100%" data-booking-delete="'+esc(b.id)+'">PERMANENTLY DELETE</button>';
 const stat=(label,value,extra)=>'<div class="gatelog-stat"><span>'+label+'</span><strong>'+value+'</strong>'+(extra||'')+'</div>';
 const summaryTiles=stat('CUSTOMER',esc(b.customerName||''),b.customerType?'<small>'+esc(String(b.customerType))+'</small>':'')
  +stat('SKIP',b.sizeYards+' yard '+esc(b.type||''))
  +stat('DATES',fmtDate(b.deliveryDate)+' → '+fmtDate(b.hireEndDate))
  +stat('STATUS',st+' · '+esc(daysLabel(b,today)));
 const expanded=[];
 if(b.phone)expanded.push(stat('PHONE',esc(b.phone)));
 if(b.email)expanded.push(stat('EMAIL',esc(b.email)));
 if(b.address)expanded.push(stat('ADDRESS',esc(b.address)));
 if(b.wasteType)expanded.push(stat('ESTIMATED WASTE',esc(b.wasteType)));
 const diText=[di.accessRestrictions,di.accessInstructions,di.deliveryLocation].filter(x=>x).map(x=>esc(x)).join(' · ');
 if(diText)expanded.push(stat('DELIVERY INSTRUCTIONS',diText));
 if(b.placementInstructions)expanded.push(stat('PLACEMENT',esc(b.placementInstructions)));
 if(b.siteName)expanded.push(stat('SITE NAME',esc(b.siteName)));
 if(b.createdBy)expanded.push(stat('CREATED BY',esc(b.createdBy)));
 if(b.deliveredDate)expanded.push(stat('DELIVERED',fmtDate(b.deliveredDate)));
 if(b.collectedDate)expanded.push(stat('COLLECTED',fmtDate(b.collectedDate)));
 if(b.cancelledReason)expanded.push(stat('CANCELLED REASON',esc(b.cancelledReason)));
 if(linkedFrom)expanded.push('<div class="gatelog-stat"><span>EXCHANGED FROM</span><strong>'+linkedFrom.sizeYards+' yard '+esc(linkedFrom.type||'')+'</strong><button type="button" class="gatelog-action" data-booking-open="'+esc(linkedFrom.id)+'">OPEN</button></div>');
 if(linkedTo)expanded.push('<div class="gatelog-stat"><span>EXCHANGED TO</span><strong>'+linkedTo.sizeYards+' yard '+esc(linkedTo.type||'')+'</strong><button type="button" class="gatelog-action" data-booking-open="'+esc(linkedTo.id)+'">OPEN</button></div>');
 return '<div class="gatelog-modal yardhub-modal-shell" id="bookingDetailModal" role="dialog" aria-modal="true" aria-labelledby="bookingDetailModalTitle">'
  +'<div class="gatelog-modal-backdrop" data-booking-close></div>'
  +'<section class="gatelog-modal-window"><header class="gatelog-modal-head">'
  +'<div><div class="gatelog-eyebrow">WORKSITE PILOT</div><h2 id="bookingDetailModalTitle">BOOKING · '+b.sizeYards+' YARD '+esc(String(b.type||'').toUpperCase())+'</h2></div>'
  +'<button class="gatelog-modal-close" id="bookingDetailClose" data-booking-close aria-label="Close">×</button></header>'
  +(lastBookingMessage.text?'<div id="bookingDetailMessage" class="apex-modal-status'+(lastBookingMessage.error?' error':'')+'" role="status">'+esc(lastBookingMessage.text)+'</div>':'')
  +'<div class="gatelog-statistics-grid">'+summaryTiles+'</div>'
  +'<div class="gatelog-toolbar-actions"><button type="button" class="gatelog-action" id="bookingDetailExpand">'+(detailExpanded?'▴ FEWER DETAILS':'▾ MORE DETAILS')+'</button></div>'
  +(detailExpanded&&expanded.length?'<div class="gatelog-statistics-grid">'+expanded.join('')+'</div>':'')
  +(collectChoiceOpen?'<div class="gatelog-form-actions gatelog-detail-actions"><p class="gatelog-modal-intro" style="margin:0">How did the skip come back?</p><button type="button" class="gatelog-action" data-booking-collect-damaged>DAMAGED</button><button type="button" class="gatelog-action gatelog-action-primary" data-booking-collect-fine>FINE — BACK TO AVAILABLE</button><button type="button" class="gatelog-action" data-booking-collect-cancel>CANCEL — DO NOT COLLECT</button></div>'
   :(actions||deleteAction?'<div class="gatelog-form-actions gatelog-detail-actions">'
    +(actions?'<div class="gatelog-toolbar-actions">'+actions+'</div>':'')
    +(deleteAction?'<div>'+deleteAction+'</div>':'')
    +'<button type="button" class="gatelog-action" style="width:100%" data-booking-close>DONE</button>'
    +'</div>':''))
  +(editOpen?editFormHtml(b):'')
  +(exchangeOpen?exchangeFormHtml(b,today):'')
  +'</section></div>';
}
function editFormHtml(b){
 const di=b.deliveryInstructions||{};
 // Size, type and customer are NOT editable after booking — only dates and
 // details. To change those, cancel and re-book.
 return '<div class="gatelog-register-body"><h3>EDIT DATES / DETAILS</h3>'
  +'<p class="gatelog-muted">Size, type and customer cannot be changed after booking — cancel and re-book instead.</p>'
  +'<div class="field"><label for="bookingEditDelivery">Delivery date</label><input id="bookingEditDelivery" type="date" value="'+esc(b.deliveryDate||'')+'"></div>'
  +'<div class="field"><label for="bookingEditEnd">Hire end date</label><input id="bookingEditEnd" type="date" value="'+esc(b.hireEndDate||'')+'"></div>'
  +'<div class="field"><label for="bookingEditWaste">Estimated type of Waste (optional)</label><input id="bookingEditWaste" maxlength="200" value="'+esc(b.wasteType||'')+'"></div>'
  +'<div class="field"><label for="bookingEditAddress">Address</label><input id="bookingEditAddress" maxlength="300" value="'+esc(b.address||'')+'"></div>'
  +'<div class="field"><label for="bookingEditPhone">Phone</label><input id="bookingEditPhone" type="tel" maxlength="30" value="'+esc(b.phone||'')+'"></div>'
  +'<div class="field"><label for="bookingEditEmail">Email</label><input id="bookingEditEmail" type="email" maxlength="120" value="'+esc(b.email||'')+'"></div>'
  +'<h3>Delivery Instructions (optional)</h3>'
  +'<div class="field"><label for="bookingEditAccessRestrictions">Access restrictions</label><input id="bookingEditAccessRestrictions" maxlength="300" value="'+esc(di.accessRestrictions||'')+'"></div>'
  +'<div class="field"><label for="bookingEditAccessInstructions">Access instructions</label><input id="bookingEditAccessInstructions" maxlength="300" value="'+esc(di.accessInstructions||'')+'"></div>'
  +'<div class="field"><label for="bookingEditDeliveryLocation">Delivery location</label><input id="bookingEditDeliveryLocation" maxlength="300" value="'+esc(di.deliveryLocation||'')+'"></div>'
  +'<div class="field"><label for="bookingEditPlacement">Placement instructions</label><textarea id="bookingEditPlacement" maxlength="500" rows="3">'+esc(b.placementInstructions||'')+'</textarea></div>'
  +'<div class="field"><label for="bookingEditSiteName">Site name (optional)</label><input id="bookingEditSiteName" maxlength="200" value="'+esc(b.siteName||'')+'"></div>'
  +'<div class="gatelog-form-actions"><button type="button" id="bookingEditCancel">CANCEL</button><button type="button" class="gatelog-action gatelog-action-primary" id="bookingEditSave">SAVE CHANGES</button></div></div>';
}
function exchangeFormHtml(b,today){
 // Same-size exchange is ALLOWED (assembly alignment, 5 Dec 2026): the
 // server judges availability on the post-exchange set, so the old booking
 // completing in the same write frees one unit of the current size+type.
 // availableCombos() counts the old booking as active, so the current
 // combo is missing from it exactly when it is fully out — add it back
 // with its post-exchange availability (derived available + 1 freed unit).
 const combos=availableCombos();
 const curSize=parseInt(b.sizeYards,10),curType=String(b.type||'');
 if(curSize&&curType&&!combos.some(c=>c.sizeYards===curSize&&String(c.type)===curType)){
  combos.push({sizeYards:curSize,type:curType,available:availableFor(curSize,curType)+1});
  combos.sort((a,b)=>a.sizeYards-b.sizeYards||String(a.type).localeCompare(String(b.type)));
 }
 return '<div class="gatelog-register-body"><h3>EXCHANGE — COLLECT THIS HIRE AND START A NEW ONE</h3>'
  +'<div class="field"><label for="bookingExchangeSize">Replacement size + type</label><select id="bookingExchangeSize">'+(combos.length?combos.map(c=>'<option value="'+c.sizeYards+'|'+esc(c.type)+'">'+c.sizeYards+' yard '+esc(c.type)+' — '+c.available+' available'+(c.sizeYards===curSize&&String(c.type)===curType?' · current size':'')+'</option>').join(''):'<option value="">No replacements available</option>')+'</select></div>'
  +'<div class="field"><label for="bookingExchangeDelivery">New delivery date</label><input id="bookingExchangeDelivery" type="date" value="'+today+'"></div>'
  +'<div class="field"><label for="bookingExchangeEnd">New hire end date</label><input id="bookingExchangeEnd" type="date" value="'+addDaysISO(today,14)+'"></div>'
  +'<div class="field"><label for="bookingExchangeDamaged"><input id="bookingExchangeDamaged" type="checkbox"> Skip came back damaged (adds one to out of service)</label></div>'
  +'<div class="gatelog-form-actions"><button type="button" id="bookingExchangeCancel">CANCEL</button><button type="button" class="gatelog-action gatelog-action-primary" id="bookingExchangeConfirm">CONFIRM EXCHANGE</button></div></div>';
}
function wireDetailForm(detail,rights,today){
 const expandBtn=$('bookingDetailExpand');
 if(expandBtn)expandBtn.onclick=()=>{detailExpanded=!detailExpanded;render();const again=$('bookingDetailExpand');if(again)again.focus()};
 document.querySelectorAll('[data-booking-close]').forEach(b=>{b.onclick=()=>closeDetail()});
 if(!detail)return;
 const b=detail;
 const deliverBtn=document.querySelector('[data-booking-deliver]');
 if(deliverBtn)deliverBtn.onclick=async()=>{deliverBtn.disabled=true;try{await markDelivered(b.id);message('Booking marked delivered — now ON HIRE.');render()}catch(e){message(e.message||'Could not mark delivered.',true)}finally{deliverBtn.disabled=false}};
 const collectBtn=document.querySelector('[data-booking-collect]');
 if(collectBtn)collectBtn.onclick=()=>{collectChoiceOpen=true;render();const first=document.querySelector('[data-booking-collect-fine]');if(first)first.focus()};
 const collectDamaged=document.querySelector('[data-booking-collect-damaged]');
 if(collectDamaged)collectDamaged.onclick=async()=>{collectChoiceOpen=false;collectDamaged.disabled=true;try{await markCollected(b.id,true);message('Skip collected — one more out of service (damaged).');render()}catch(e){collectChoiceOpen=false;render();message(e.message||'Could not mark collected.',true)}finally{collectDamaged.disabled=false}};
 const collectFine=document.querySelector('[data-booking-collect-fine]');
 if(collectFine)collectFine.onclick=async()=>{collectChoiceOpen=false;collectFine.disabled=true;try{await markCollected(b.id,false);message('Skip collected — back to available.');render()}catch(e){collectChoiceOpen=false;render();message(e.message||'Could not mark collected.',true)}finally{collectFine.disabled=false}};
 const collectCancel=document.querySelector('[data-booking-collect-cancel]');
 if(collectCancel)collectCancel.onclick=()=>{collectChoiceOpen=false;render()};
 const cancelBtn=document.querySelector('[data-booking-cancel]');
 if(cancelBtn)cancelBtn.onclick=async()=>{
  const reason=await window.yardhubPrompt({title:'Cancel this booking',body:'Type a reason for cancelling this booking.',inputLabel:'REASON FOR CANCELLATION',confirmLabel:'CANCEL BOOKING',danger:true});
  if(reason===null)return;
  if(!String(reason).trim()){window.yardhubAlert('Type a reason for the cancellation.');return}
  cancelBtn.disabled=true;
  try{await cancelBooking(b.id,reason);message('Booking cancelled — one unit back to available.');render()}catch(e){message(e.message||'Could not cancel the booking.',true)}finally{cancelBtn.disabled=false}};
 const deleteBtn=document.querySelector('[data-booking-delete]');
 if(deleteBtn)deleteBtn.onclick=async()=>{
  // Typed confirmation, following the waste-type / staff precedents for
  // permanent deletes: type the booking's customer name exactly. The
  // server enforces the same check, and refuses ACTIVE bookings with 409.
  const confirmed=await window.yardhubTypedConfirm({title:'Permanently remove this booking?',body:'Permanently remove this booking for '+b.customerName+'? This cannot be undone. The customer record stays.',expected:b.customerName,confirmLabel:'PERMANENTLY REMOVE',danger:true});
  if(!confirmed){message('Removal cancelled.',true);return}
  const typed=b.customerName;
  deleteBtn.disabled=true;
  try{await deleteBooking(b.id,typed);detailOpen=false;detailId=null;editOpen=false;exchangeOpen=false;collectChoiceOpen=false;render();message('Booking permanently removed.')}catch(e){message(e.message||'Could not remove the booking.',true)}finally{deleteBtn.disabled=false}};
 const editBtn=document.querySelector('[data-booking-edit]');
 if(editBtn)editBtn.onclick=()=>{editOpen=!editOpen;exchangeOpen=false;render()};
 const exchangeBtn=document.querySelector('[data-booking-exchange]');
 if(exchangeBtn)exchangeBtn.onclick=()=>{exchangeOpen=!exchangeOpen;editOpen=false;render()};
 const editSave=$('bookingEditSave');
 if(editSave)editSave.onclick=async()=>{
  const deliveryDate=$('bookingEditDelivery').value,hireEndDate=$('bookingEditEnd').value;
  if(!isDateStr(deliveryDate)||!isDateStr(hireEndDate)||daysBetween(deliveryDate,hireEndDate)<1){window.yardhubAlert('The hire end date must be after the delivery date.');return}
  editSave.disabled=true;
  try{await updateBooking(b.id,{deliveryDate:deliveryDate,hireEndDate:hireEndDate,wasteType:$('bookingEditWaste').value.trim(),address:$('bookingEditAddress').value.trim(),phone:$('bookingEditPhone').value.trim(),email:$('bookingEditEmail').value.trim(),deliveryInstructions:{accessRestrictions:$('bookingEditAccessRestrictions').value.trim(),accessInstructions:$('bookingEditAccessInstructions').value.trim(),deliveryLocation:$('bookingEditDeliveryLocation').value.trim()},placementInstructions:$('bookingEditPlacement').value.trim(),siteName:$('bookingEditSiteName').value.trim()});editOpen=false;message('Booking updated.');render()}catch(e){message(e.message||'Could not save the booking.',true)}finally{editSave.disabled=false}};
 const editCancel=$('bookingEditCancel');if(editCancel)editCancel.onclick=()=>{editOpen=false;render()};
 const exConfirm=$('bookingExchangeConfirm');
 if(exConfirm)exConfirm.onclick=async()=>{
  const parts=String($('bookingExchangeSize').value||'').split('|');
  const sizeYards=parseInt(parts[0],10),type=String(parts[1]||'').trim();
  if(!sizeYards||!type){window.yardhubAlert('Choose a replacement size and type.');return}
  const deliveryDate=$('bookingExchangeDelivery').value,hireEndDate=$('bookingExchangeEnd').value;
  if(!isDateStr(deliveryDate)||!isDateStr(hireEndDate)||daysBetween(deliveryDate,hireEndDate)<1){window.yardhubAlert('The hire end date must be after the delivery date.');return}
  if(!(await window.yardhubConfirm({title:'Exchange this booking?',body:'Exchange to a '+sizeYards+' yard '+type+' skip, '+fmtDate(deliveryDate)+' to '+fmtDate(hireEndDate)+'? One action: this hire completes and the new booking starts.',confirmLabel:'EXCHANGE BOOKING'})))return;
  exConfirm.disabled=true;
  try{const created=await exchangeBooking(b.id,{sizeYards:sizeYards,type:type,deliveryDate:deliveryDate,hireEndDate:hireEndDate,damaged:$('bookingExchangeDamaged').checked});
   exchangeOpen=false;collectChoiceOpen=false;detailId=created?created.id:detailId;detailOpen=true;detailExpanded=false;editOpen=false;
   message(created?'Exchange saved — '+created.sizeYards+' yard '+created.type+' now booked until '+fmtDate(created.hireEndDate)+'.':'Exchange saved.');
   render();const closeBtn=$('bookingDetailClose');if(closeBtn)closeBtn.focus()}catch(e){message(e.message||'Could not exchange the booking.',true)}finally{exConfirm.disabled=false}};
 const exCancel=$('bookingExchangeCancel');if(exCancel)exCancel.onclick=()=>{exchangeOpen=false;render()};
}
// ---- Status / past-bookings pop-up: one .gatelog-modal listing one
// status's bookings as tiles (same bookingRow tiles as the list); tapping
// a tile opens its detail pop-up on top. PAST lists COMPLETED + CANCELLED
// together. Rendered inside the booking screen, like the detail pop-up,
// so the existing tile wiring in render() covers the tiles in here too.
function statusModalHtml(status,rights,today){
 const list=statusBookings(status,today);
 const title=status==='PAST'?'PAST BOOKINGS':status+' BOOKINGS';
 const empty={UPCOMING:'No upcoming bookings.','ON HIRE':'Nothing on hire.','OVERDUE':'Nothing overdue — good.','COMPLETED':'No completed bookings yet.','PAST':'No past bookings yet.'}[status]||'No bookings.';
 return '<div class="gatelog-modal yardhub-modal-shell" id="bookingStatusModal" role="dialog" aria-modal="true" aria-labelledby="bookingStatusModalTitle">'
  +'<div class="gatelog-modal-backdrop" data-status-close></div>'
  +'<section class="gatelog-modal-window"><header class="gatelog-modal-head">'
  +'<div><div class="gatelog-eyebrow">WORKSITE PILOT</div><h2 id="bookingStatusModalTitle">'+title+'</h2></div>'
  +'<button class="gatelog-modal-close" id="bookingStatusClose" data-status-close aria-label="Close">×</button></header>'
  +(rights.view?'':'<div class="gatelog-message" role="note">'+noticeText()+'</div>')
  +'<div class="gatelog-list">'+(list.length?list.map(b=>bookingRow(b,today)).join(''):'<div class="gatelog-empty" role="status">'+empty+'</div>')+'</div>'
  +'<div class="gatelog-form-actions"><button type="button" class="gatelog-action" style="width:100%;min-height:44px" data-status-close>DONE</button></div>'
  +'</section></div>';
}
function openStatusPop(status){
 statusPop=status;view='list';bookingModalHistoryPush();render();
 const closeBtn=$('bookingStatusClose');if(closeBtn)closeBtn.focus();
}
function closeStatusPop(){
 statusPop=null;bookingModalHistoryBack();render();
}
// ---- Booking detail pop-up (point 4) open/close.
// Body scroll lock reflects whether ANY modal is open (detail, status /
// past, or any SKIPS settings pop-up) — never blindly removed while
// another is open.
function syncModalBodyClass(){
 const s=$('skipsSettingsModal');
 const types=$('skipsSettingsTypesModal');
 const sizes=$('skipsSettingsSizesModal');
 const stats=$('skipsSettingsStatsModal');
 const owned=$('skipsOwnedModal');
 const inv=$('skipsSettingsInventoryModal');
 const d=$('bookingDetailModal');
 const st=$('bookingStatusModal');
 const c=$('bookingCreateModal');
 document.body.classList.toggle('gatelog-modal-open',!!((s&&!s.hidden)||(types&&!types.hidden)||(sizes&&!sizes.hidden)||(stats&&!stats.hidden)||(owned&&!owned.hidden)||(inv&&!inv.hidden)||d||st||c));
}
function openDetail(id){
 detailId=id;detailOpen=true;lastBookingMessage={text:'',error:false};detailExpanded=false;editOpen=false;exchangeOpen=false;collectChoiceOpen=false;bookingModalHistoryPush();render();
 const closeBtn=$('bookingDetailClose');if(closeBtn)closeBtn.focus();
}
function closeDetail(){
 detailOpen=false;editOpen=false;exchangeOpen=false;collectChoiceOpen=false;bookingModalHistoryBack();render();
}
if(window.YARDHUB_MODAL_CLOSERS)window.YARDHUB_MODAL_CLOSERS.push(()=>{if(createOpen){createOpen=false;bookingModalHistoryPushed=false;render();return true}if(detailOpen){detailOpen=false;editOpen=false;exchangeOpen=false;collectChoiceOpen=false;bookingModalHistoryPushed=false;render();return true}if(statusPop){statusPop=null;bookingModalHistoryPushed=false;render();return true}return false});
document.addEventListener('keydown',e=>{
 if(e.key!=='Escape')return;
 // The settings pop-up's own listener (skips-app.js, registered first)
 // closes settings first and stops this listener when it did.
 // The create pop-up is topmost when open (it opens over the list, and
 // detail/status cannot be open with it), so it closes first here.
 if(createOpen)closeCreate();
 else if(detailOpen)closeDetail();
 else if(statusPop)closeStatusPop();
});
async function load(){
 const offline=window.YARDHUB_GITHUB_OFFLINE===true;
 try{
  const result=await window.DowntimeCentral.state();
  // The customer picker reads from the real get-state payload —
  // bank.bookings.customers — on every plain load(). No test-state
  // injection and no other module is involved in the load path.
  bookings=Array.isArray(result.payload?.bookings?.bookings)?result.payload.bookings.bookings:[];
  customers=Array.isArray(result.payload?.bookings?.customers)?result.payload.bookings.customers.map(c=>({id:String(c.id||''),name:String(c.name||''),customerType:String(c.customerType||'').toLowerCase(),address:String(c.address||''),phone:String(c.phone||''),email:String(c.email||''),})).filter(c=>c.id&&c.name):[];
  inventory=Array.isArray(result.payload?.skips?.inventory)?result.payload.skips.inventory:[];
  settings=result.payload?.skips?.settings||{types:[],sizes:[]};
  version=parseInt(result.version,10)||version;loaded=true;render();
  if(offline)message('OFFLINE · CACHED DATA · READ ONLY — bookings and skip changes need a connection.',true);
 }catch(error){message(error.message||'Bookings could not be loaded.',true);render();}
}
function open(){
 const disabled=window.YARDHUB_ACTIVE_COMPANY?.disabledModules;
 if(Array.isArray(disabled)&&disabled.map(v=>String(v).toUpperCase()).includes('BOOKING')){window.yardhubAlert(window.YARDHUB_WORDING.MODULE_DISABLED);return}
 const hub=$('yardHub');if(!hub||hub.hidden)return;
 const show=()=>{if(window.SKIPS&&typeof window.SKIPS.showHome==='function')window.SKIPS.showHome();const skipsMsg=$('skipsMessage');if(skipsMsg){skipsMsg.textContent='';skipsMsg.classList.remove('error')}ensureWorkspace();document.querySelectorAll('.yard-hub-inner>.yard-hero,.yard-hub-inner>.yard-modules-heading,.yard-hub-inner>.yard-grid,.yard-hub-inner>footer.yard-hub-footer').forEach(x=>x.hidden=true);$('bookingWorkspace').hidden=false;window.scrollTo({top:0,behavior:'instant'});return load().catch(e=>message(e.message,true))};
 if(typeof window.YARDHUB_OPEN_MODULE==='function')window.YARDHUB_OPEN_MODULE('booking',show).catch(()=>{});
 else show();
}
window.BOOKING={open,showHome,render,load,openDetail,closeDetail,openStatusPop,closeStatusPop,createSkipBooking,openCreate,closeCreate,markDelivered,markCollected,cancelBooking,updateBooking,exchangeBooking,deleteBooking,derivedOverdue,filterCounts,availableFor,availableCombos,shownBookings,statusBookings,rights:bookingRights,setVersion:v=>{version=parseInt(v,10)||0},setTestState:o=>{if(o.bookings)bookings=o.bookings;if(o.customers)customers=o.customers;if(o.inventory)inventory=o.inventory;if(o.settings)settings=o.settings;if(o.version!==undefined)version=parseInt(o.version,10)||0;if(o.filter)filter=o.filter;if(o.search!==undefined)search=o.search;if(o.view)view=o.view;if(o.detailId!==undefined)detailId=o.detailId;if(o.detailOpen!==undefined)detailOpen=!!o.detailOpen;if(o.detailExpanded!==undefined)detailExpanded=!!o.detailExpanded;if(o.statusPop!==undefined)statusPop=o.statusPop;}};
})();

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

const $=id=>document.getElementById(id);
const TYPES={
  IDEA:{label:'IDEA',icon:'\u{1F4A1}',cls:'idea'},
  REMINDER:{label:'REMINDER',icon:'\u2757',cls:'reminder'},
  MESSAGE:{label:'MESSAGE',icon:'\u2709',cls:'message'},
  PURCHASE:{label:'PURCHASE REQUEST',icon:'\u{1F9FA}',cls:'purchase'}
};
const FILTERS=['ALL','IDEA','REMINDER','MESSAGE','PURCHASE'];
let pins=[],filter='ALL',version=0,loaded=false,addOpen=false;
function esc(value){return String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}
// Bulletin rights are decided HERE, from the server-provided session user
// (window.DowntimeCentral.session.user, set by central-bank get-state as
// safeUser: username, tier, rootsAuthority, yardRolePermissions) — NOT from
// the host page's global permission(). The host page (index.html) is cached
// independently of this file: a tab running an older index.html (before PR #27
// added canBulletinRoot) hides ADD NOTE for DEV even though the server grants
// it, because that old permission() never consults canManageUsersRoot() for
// bulletin names and the DEV row has no canonical userId/staffId, so its
// canonical branch falls through to legacy tier defaults that have no
// canAddBulletin. The server still enforces priv.canAddBulletin on
// bulletin-add/pin/remove/approve, so this client gate only controls
// visibility — it cannot grant a save the server refuses.
// Rule (mirrors server isPermanentDeleteRoot, central-bank/index.ts:239, plus
// the resolver Bulletin INPUT default for roles without a Bulletin row, which
// the server already applies when resolving yardRolePermissions):
//  - ROOTS (rootsAuthority DEV/DEV1/ADMIN, or username DEV, or tier
//    OWNER/DEVACC): view/add/manage/approve. Offline still blocks add/manage/
//    approve, view stays allowed.
//  - Otherwise the stored Bulletin row: view/add(enter)/manage, approve=manage.
//  - No Bulletin row stored: the resolver default INPUT applies (view and
//    add) — a role stored before PR #26 has no row, and the resolver
//    (yard-role-resolver.mjs) grants it INPUT. Only an explicit Bulletin
//    OFF row (all flags false) is read-only.
//  - No session user at all: read-only.
function sessionUser(){return window.DowntimeCentral?.session?.user||null}
function isBulletinRoot(user){
 if(!user||typeof user!=='object')return false;
 if(['DEV','DEV1','ADMIN'].includes(String(user.rootsAuthority||'').toUpperCase()))return true;
 if(String(user.username||'').trim().toUpperCase()==='DEV')return true;
 return ['OWNER','DEVACC'].includes(String(user.tier||'').trim().toUpperCase());
}
function bulletinRights(){
 const offline=window.YARDHUB_GITHUB_OFFLINE===true;
 const user=sessionUser();
 const hasPermissions=user&&typeof user==='object'&&user.yardRolePermissions&&typeof user.yardRolePermissions==='object';
 const hasBulletinRow=hasPermissions&&Object.prototype.hasOwnProperty.call(user.yardRolePermissions,'Bulletin');
 // Missing Bulletin key on an existing yardRolePermissions object means a
 // pre-PR #26 role: apply the resolver's INPUT default instead of {}.
 // An explicit stored row (including OFF) is honoured as-is; no
 // yardRolePermissions at all (legacy user) stays read-only.
 const bulletin=hasBulletinRow?user.yardRolePermissions.Bulletin||{}:(hasPermissions?{view:true,enter:true,edit:false,manage:false}:{});
 const root=isBulletinRoot(user);
 return {view:root||bulletin.view===true,add:!offline&&(root||bulletin.enter===true),manage:!offline&&(root||bulletin.manage===true),approve:!offline&&(root||bulletin.manage===true),root:root,offline:offline};
}
function noticeText(){
 const rights=bulletinRights(),user=sessionUser();
 const who=String(user?.displayName||user?.username||'DEV');
 if(rights.root&&rights.offline)return 'You are signed in as '+esc(who)+', but this device is offline \u2014 adding pins needs a connection. Reconnect and refresh the board.';
 if(rights.root)return 'You are signed in as '+esc(who)+', but this tab could not confirm your Bulletin rights. Close this tab, open a fresh tab and sign in again. If it still fails, send DEV a screenshot of this board.';
 return 'You can read the board. Adding pins needs Bulletin Board INPUT permission for your Worksite Role \u2014 ask your manager to set it in Departments.';
}
function can(name){
 const rights=bulletinRights();
 if(name==='canViewBulletin')return rights.view;
 if(name==='canAddBulletin')return rights.add;
 if(name==='canManageBulletin')return rights.manage;
 if(name==='canApproveBulletin')return rights.approve;
 return typeof permission==='function'?permission(name):false;
}
function message(text,isError){const node=$('bulletinMessage');if(!node)return;node.textContent=text||'';node.classList.toggle('error',!!isError);if(window.YardhubApex)window.YardhubApex.mirrorStatus(text,!!isError,node)}
function ensureWorkspace(){let host=$('bulletinWorkspace');if(host)return host;const parent=document.querySelector('.yard-hub-inner');if(!parent)return null;host=document.createElement('section');host.id='bulletinWorkspace';host.hidden=true;parent.insertBefore(host,parent.querySelector('.yard-hub-footer'));return host}
function showHome(){const host=$('bulletinWorkspace');if(host)host.hidden=true;document.querySelectorAll('.yard-hub-inner>.yard-hero,.yard-hub-inner>.yard-modules-heading,.yard-hub-inner>.yard-grid,.yard-hub-inner>footer.yard-hub-footer').forEach(x=>x.hidden=false);window.dispatchEvent(new Event('yard-hub:shown'));window.scrollTo({top:0,behavior:'instant'})}
function sortedPins(){return pins.slice().sort((a,b)=>{if((a.pinned===true)!==(b.pinned===true))return a.pinned===true?-1:1;return String(b.createdAt||'').localeCompare(String(a.createdAt||''))})}
function pinCard(pin){
  const type=TYPES[String(pin.type||'').toUpperCase()]||TYPES.MESSAGE;
  const isPurchase=String(pin.type||'').toUpperCase()==='PURCHASE';
  const status=isPurchase?String(pin.status||'PENDING').toUpperCase():'';
  const canManage=can('canManageBulletin'),canApprove=can('canApproveBulletin');
  const date=pin.createdAt?new Date(pin.createdAt).toLocaleString('en-GB'):'';
  const approved=isPurchase&&status==='APPROVED'?'<span class="bulletin-pin-meta">Approved by '+esc(pin.approvedBy||'')+(pin.approvedAt?' · '+new Date(pin.approvedAt).toLocaleString('en-GB'):'')+'</span>':'';
  return '<article class="bulletin-pin bulletin-pin--'+type.cls+(pin.pinned===true?' bulletin-pin--pinned':'')+'" data-pin="'+esc(pin.id)+'">'
    +'<div class="bulletin-pin-head"><span class="bulletin-pin-icon" aria-hidden="true">'+type.icon+'</span><span class="bulletin-pin-type">'+type.label+'</span>'
    +(pin.pinned===true?'<span class="bulletin-pin-pinned">PINNED</span>':'')
    +(isPurchase?'<span class="bulletin-pin-status bulletin-pin-status--'+status.toLowerCase()+'">'+status+'</span>':'')
    +'</div><h3>'+esc(pin.title)+'</h3><p>'+esc(pin.body)+'</p>'
    +'<div class="bulletin-pin-meta">'+esc(pin.author||'')+(date?' · '+date:'')+'</div>'+approved
    +'<div class="bulletin-pin-actions">'
    +(canManage?'<button type="button" data-bulletin-pin="'+esc(pin.id)+'" data-pinned="'+(pin.pinned===true?'0':'1')+'">'+(pin.pinned===true?'UNPIN':'PIN')+'</button>':'')
    +(isPurchase&&status==='PENDING'&&canApprove?'<button type="button" class="primary" data-bulletin-approve="'+esc(pin.id)+'">APPROVE</button>':'')
    +(canManage?'<button type="button" class="danger" data-bulletin-remove="'+esc(pin.id)+'">REMOVE</button>':'')
    +'</div></article>';
}
function render(){
  const host=ensureWorkspace();if(!host)return;
  const canAdd=can('canAddBulletin');
  const typeCounts={IDEA:0,REMINDER:0,MESSAGE:0,PURCHASE:0};
  pins.forEach(pin=>{const key=String(pin.type||'').toUpperCase();if(key in typeCounts)typeCounts[key]++});
  const shown=sortedPins().filter(pin=>filter==='ALL'||String(pin.type||'').toUpperCase()===filter);
  const today=new Date().toLocaleDateString('en-GB',{weekday:'long',day:'2-digit',month:'short',year:'numeric'}).toUpperCase();
  host.innerHTML='<div class="gatelog-screen bulletin-screen">'
    +'<header class="gatelog-hero">'
    +'<div class="gatelog-hero-decor" aria-hidden="true"><div class="gatelog-hero-grid"></div><div class="gatelog-hero-stripe"></div></div>'
    +'<div class="gatelog-hero-top">'
    +'<div class="gatelog-brand"><div class="gatelog-brand-name">WS PILOT</div><div class="gatelog-brand-rule"></div><div class="gatelog-session-label ws-head-person">HUB AUTHENTICATED AS<strong id="bulletinSessionUser">—</strong></div></div>'
    +'<div class="gatelog-hero-actions">'
    +'<button class="gatelog-hero-icon" id="bulletinRefresh" type="button" data-yardhub-refresh aria-label="Refresh WS PILOT data" title="Refresh WS PILOT data"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 11a8 8 0 0 0-14.9-3.9M4.5 3.5V7.5h4"/><path d="M4 13a8 8 0 0 0 14.9 3.9M19.5 20.5v-4h-4"/></svg><span class="ws-head-word" aria-hidden="true">REFRESH</span></button>'
    +'<details class="gatelog-main-menu" id="bulletinMainMenu"><summary class="gatelog-hero-icon gatelog-main-menu-trigger" aria-label="Open BULLETIN main menu" title="BULLETIN Main Menu"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6h16M4 12h16M4 18h16"/></svg><span class="ws-head-word" aria-hidden="true">MENU</span></summary>'
    +'<nav class="gatelog-main-menu-panel" aria-label="BULLETIN Main Menu"><button id="bulletinMenuRefresh" type="button">↻ &nbsp; REFRESH</button><button id="bulletinMenuHome" type="button">⌂ &nbsp; HOME</button></nav></details>'
    +'<button class="gatelog-hero-icon" id="bulletinHome" type="button" aria-label="Return to WS PILOT" title="Return to WS PILOT"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m3.5 10 8.5-7 8.5 7v10.5h-6v-7h-5v7h-6z"/></svg><span class="ws-head-word" aria-hidden="true">HOME</span></button>'
    +'</div></div>'
    +'<div class="gatelog-hero-title"><h1><span class="gatelog-title-slash">/</span><span class="gatelog-title-main">BUL</span><span class="gatelog-title-light">LETIN</span></h1><p>NOTICEBOARD · IDEAS, REMINDERS, MESSAGES AND PURCHASE REQUESTS</p></div>'
    +'</header>'
    +'<div class="gatelog-toolbar bulletin-stats"><div class="gatelog-kpis"><div class="gatelog-kpi bulletin-stat bulletin-stat--idea"><strong>'+typeCounts.IDEA+'</strong><span>IDEAS</span></div><div class="gatelog-kpi bulletin-stat bulletin-stat--reminder"><strong>'+typeCounts.REMINDER+'</strong><span>REMINDERS</span></div><div class="gatelog-kpi bulletin-stat bulletin-stat--message"><strong>'+typeCounts.MESSAGE+'</strong><span>MESSAGES</span></div><div class="gatelog-kpi bulletin-stat bulletin-stat--purchase"><strong>'+typeCounts.PURCHASE+'</strong><span>PURCHASE REQUESTS</span></div></div></div>'
    +(canAdd?'<div class="gatelog-toolbar-actions gatelog-new-visit-row bulletin-new-note-row"><button type="button" class="gatelog-action gatelog-action-primary" id="bulletinAddToggle">＋ ADD NOTE</button></div>':'')
    +'<div id="bulletinMessage" class="bulletin-message" role="status"></div>'
    +(canAdd&&addOpen?'<div class="bulletin-add"><h2>ADD A PIN</h2>'
      +'<div class="field"><label for="bulletinType">Pin type</label><select id="bulletinType"><option value="IDEA">IDEA · lightbulb</option><option value="REMINDER">REMINDER · exclamation mark</option><option value="MESSAGE">MESSAGE · envelope</option><option value="PURCHASE">PURCHASE REQUEST · shopping basket</option></select></div>'
      +'<div class="field"><label for="bulletinTitle">Title</label><input id="bulletinTitle" maxlength="80" placeholder="Short title"></div>'
      +'<div class="field"><label for="bulletinBody">Message</label><textarea id="bulletinBody" maxlength="500" rows="3" placeholder="Write the pin"></textarea></div>'
      +'<div class="bulletin-form-actions"><button type="button" id="bulletinAddCancel">CANCEL</button><button type="button" class="primary" id="bulletinAddBtn">ADD PIN</button></div></div>'
      :(!canAdd?'<div class="bulletin-notice" role="note">'+noticeText()+'</div>':''))
    +'<section class="gatelog-register"><div class="gatelog-register-heading"><h2>PIN BOARD</h2><span class="gatelog-muted">'+today+' · '+pins.length+' PIN'+(pins.length===1?'':'S')+'</span></div>'
    +'<div class="bulletin-register-body"><div class="bulletin-filters" role="group" aria-label="Filter pins by type">'
    +FILTERS.map(key=>'<button type="button" class="bulletin-filter'+(filter===key?' is-active':'')+'" data-bulletin-filter="'+key+'" aria-pressed="'+(filter===key)+'">'+(key==='ALL'?'ALL':TYPES[key].label)+'</button>').join('')
    +'</div>'
    +'<div class="bulletin-list">'+(shown.length?shown.map(pinCard).join(''):'<div class="bulletin-empty-panel" role="status"><span class="bulletin-empty-icon" aria-hidden="true">📌</span><strong>No pins yet'+(filter==='ALL'?'':' for this type')+'.</strong><span>'+(canAdd?'Tap ＋ ADD NOTE above to pin the first one.':'Pins added by your team will appear here.')+'</span></div>')+'</div>'
    +'</div></section>'
    +'</div>';
  $('bulletinHome').onclick=showHome;
  const bulletinMenu=$('bulletinMainMenu');
  const bulletinMenuRefresh=$('bulletinMenuRefresh');
  if(bulletinMenuRefresh)bulletinMenuRefresh.onclick=()=>{if(bulletinMenu)bulletinMenu.open=false;load().catch(e=>message(e.message||'Bulletin could not be refreshed.',true))};
  const bulletinMenuHome=$('bulletinMenuHome');
  if(bulletinMenuHome)bulletinMenuHome.onclick=()=>{if(bulletinMenu)bulletinMenu.open=false;showHome()};
  const bulletinSessionUser=$('bulletinSessionUser');
  if(bulletinSessionUser){const s=window.DowntimeCentral?.session;bulletinSessionUser.textContent=String(s?.user?.displayName||s?.user?.username||s?.username||s?.name||s?.operator_name||'—').toUpperCase()}
  $('bulletinRefresh').onclick=()=>{load().catch(e=>message(e.message||'Bulletin could not be refreshed.',true))};
  const addToggle=$('bulletinAddToggle');
  if(addToggle)addToggle.onclick=()=>{addOpen=!addOpen;render();if(addOpen)$('bulletinTitle')?.focus()};
  const addCancel=$('bulletinAddCancel');
  if(addCancel)addCancel.onclick=()=>{addOpen=false;render()};
  host.querySelectorAll('[data-bulletin-filter]').forEach(btn=>{btn.onclick=()=>{filter=btn.dataset.bulletinFilter;render()}});
  const addBtn=$('bulletinAddBtn');
  if(addBtn)addBtn.onclick=async()=>{
    if(!can('canAddBulletin')){window.yardhubAlert('Only someone who can add pins can do this. Ask your manager.');return}
    const type=$('bulletinType').value,title=$('bulletinTitle').value.trim(),body=$('bulletinBody').value.trim();
    if(!title||!body){window.yardhubAlert('Enter both a title and a message for the pin.');return}
    addBtn.disabled=true;
    try{const result=await window.DowntimeCentral.bulletinAdd({type,title,body},version);pins=Array.isArray(result.pins)?result.pins:pins;version=Number(result.version)||version;message('Pin added.');addOpen=false;render()}
    catch(error){message(error.message||'Pin could not be added.',true)}
    finally{addBtn.disabled=false}
  };
  host.querySelectorAll('[data-bulletin-pin]').forEach(btn=>{btn.onclick=async()=>{
    btn.disabled=true;
    try{const result=await window.DowntimeCentral.bulletinPin(btn.dataset.bulletinPin,btn.dataset.pinned==='1',version);pins=Array.isArray(result.pins)?result.pins:pins;version=Number(result.version)||version;render()}
    catch(error){message(error.message||'Pin could not be changed.',true)}
    finally{btn.disabled=false}
  }});
  host.querySelectorAll('[data-bulletin-remove]').forEach(btn=>{btn.onclick=async()=>{
    if(!(await window.yardhubConfirm({title:'Remove this pin?',body:'Remove this pin permanently? It cannot be got back.',confirmLabel:'REMOVE PIN',danger:true})))return;
    btn.disabled=true;
    try{const result=await window.DowntimeCentral.bulletinRemove(btn.dataset.bulletinRemove,version);pins=Array.isArray(result.pins)?result.pins:pins;version=Number(result.version)||version;message('Pin removed.');render()}
    catch(error){message(error.message||'Pin could not be removed.',true)}
    finally{btn.disabled=false}
  }});
  host.querySelectorAll('[data-bulletin-approve]').forEach(btn=>{btn.onclick=async()=>{
    if(!(await window.yardhubConfirm({title:'Approve this purchase request?',body:'Approve this purchase request? The person who asked will see it as approved.',confirmLabel:'APPROVE REQUEST'})))return;
    btn.disabled=true;
    try{const result=await window.DowntimeCentral.bulletinApprove(btn.dataset.bulletinApprove,version);pins=Array.isArray(result.pins)?result.pins:pins;version=Number(result.version)||version;message('Purchase request approved.');render()}
    catch(error){message(error.message||'Purchase request could not be approved.',true)}
    finally{btn.disabled=false}
  }});
}
async function load(){
  if(window.YARDHUB_GITHUB_OFFLINE===true){message('Offline — showing saved data. You can look, but changes will not save.',true);render();return}
  const result=await window.DowntimeCentral.state();
  pins=Array.isArray(result.payload?.bulletin?.pins)?result.payload.bulletin.pins:[];
  version=Number(result.version)||version;loaded=true;render();
}
function open(){
  const disabled=window.YARDHUB_ACTIVE_COMPANY?.disabledModules;
  if(Array.isArray(disabled)&&disabled.map(v=>String(v).toUpperCase()).includes('BULLETIN')){window.yardhubAlert(window.YARDHUB_WORDING.MODULE_DISABLED);return}
  const hub=$('yardHub');if(!hub||hub.hidden)return;
  const show=()=>{ensureWorkspace();document.querySelectorAll('.yard-hub-inner>.yard-hero,.yard-hub-inner>.yard-modules-heading,.yard-hub-inner>.yard-grid,.yard-hub-inner>footer.yard-hub-footer').forEach(x=>x.hidden=true);$('bulletinWorkspace').hidden=false;window.scrollTo({top:0,behavior:'instant'});return load().catch(e=>message(e.message,true))};
  if(typeof window.YARDHUB_OPEN_MODULE==='function')window.YARDHUB_OPEN_MODULE('bulletin',show).catch(()=>{});
  else show();
}
window.BULLETIN={open,showHome,render,load};
})();

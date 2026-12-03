(()=>{'use strict';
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
function can(name){return typeof permission==='function'?permission(name):false}
function message(text,isError){const node=$('bulletinMessage');if(!node)return;node.textContent=text||'';node.classList.toggle('error',!!isError)}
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
  const pinnedCount=pins.filter(pin=>pin.pinned===true).length;
  const shown=sortedPins().filter(pin=>filter==='ALL'||String(pin.type||'').toUpperCase()===filter);
  host.innerHTML='<div class="bulletin-screen">'
    +'<div class="bulletin-hero"><div><button class="yard-hub-back" type="button" id="bulletinBack">‹ BACK TO WS PILOT</button><h1>BULLETIN</h1><p>NOTICEBOARD · IDEAS, REMINDERS, MESSAGES AND PURCHASE REQUESTS</p><p class="bulletin-count">'+pins.length+' PIN'+(pins.length===1?'':'S')+' · '+pinnedCount+' PINNED</p></div>'
    +'<div class="bulletin-hero-actions">'
    +(canAdd?'<button type="button" class="primary bulletin-add-btn" id="bulletinAddToggle">＋ ADD NOTE</button>':'')
    +'<button class="yardhub-refresh-icon" type="button" id="bulletinRefresh" data-yardhub-refresh aria-label="Refresh bulletin board" title="Refresh bulletin board"><svg class="yardhub-refresh-svg" viewBox="0 0 24 24" aria-hidden="true"><path d="M20 11a8 8 0 0 0-14.9-3.9M4.5 3.5V7.5h4"/><path d="M4 13a8 8 0 0 0 14.9 3.9M19.5 20.5v-4h-4"/></svg></button></div></div>'
    +'<div class="bulletin-filters" role="group" aria-label="Filter pins by type">'
    +FILTERS.map(key=>'<button type="button" class="bulletin-filter'+(filter===key?' is-active':'')+'" data-bulletin-filter="'+key+'" aria-pressed="'+(filter===key)+'">'+(key==='ALL'?'ALL':TYPES[key].label)+'</button>').join('')
    +'</div>'
    +'<div id="bulletinMessage" class="bulletin-message" role="status"></div>'
    +(canAdd&&addOpen?'<div class="bulletin-add"><h2>ADD A PIN</h2>'
      +'<div class="field"><label for="bulletinType">Pin type</label><select id="bulletinType"><option value="IDEA">IDEA · lightbulb</option><option value="REMINDER">REMINDER · exclamation mark</option><option value="MESSAGE">MESSAGE · envelope</option><option value="PURCHASE">PURCHASE REQUEST · shopping basket</option></select></div>'
      +'<div class="field"><label for="bulletinTitle">Title</label><input id="bulletinTitle" maxlength="80" placeholder="Short title"></div>'
      +'<div class="field"><label for="bulletinBody">Message</label><textarea id="bulletinBody" maxlength="500" rows="3" placeholder="Write the pin"></textarea></div>'
      +'<div class="bulletin-form-actions"><button type="button" id="bulletinAddCancel">CANCEL</button><button type="button" class="primary" id="bulletinAddBtn">ADD PIN</button></div></div>'
      :(!canAdd?'<div class="bulletin-notice" role="note">You can read the board. Adding pins needs Bulletin Board INPUT permission for your Worksite Role — ask DEV to set it in ACCESS AND RIGHTS.</div>':''))
    +'<div class="bulletin-list">'+(shown.length?shown.map(pinCard).join(''):'<div class="bulletin-empty-panel" role="status"><span class="bulletin-empty-icon" aria-hidden="true">📌</span><strong>No pins yet'+(filter==='ALL'?'':' for this type')+'.</strong><span>'+(canAdd?'Tap ＋ ADD NOTE above to pin the first one.':'Pins added by your team will appear here.')+'</span></div>')+'</div>'
    +'</div>';
  $('bulletinBack').onclick=showHome;
  $('bulletinRefresh').onclick=()=>{load().catch(e=>message(e.message||'Bulletin could not be refreshed.',true))};
  const addToggle=$('bulletinAddToggle');
  if(addToggle)addToggle.onclick=()=>{addOpen=!addOpen;render();if(addOpen)$('bulletinTitle')?.focus()};
  const addCancel=$('bulletinAddCancel');
  if(addCancel)addCancel.onclick=()=>{addOpen=false;render()};
  host.querySelectorAll('[data-bulletin-filter]').forEach(btn=>{btn.onclick=()=>{filter=btn.dataset.bulletinFilter;render()}});
  const addBtn=$('bulletinAddBtn');
  if(addBtn)addBtn.onclick=async()=>{
    if(!can('canAddBulletin')){alert('Bulletin Board INPUT permission is required to add a pin.');return}
    const type=$('bulletinType').value,title=$('bulletinTitle').value.trim(),body=$('bulletinBody').value.trim();
    if(!title||!body){alert('Enter both a title and a message for the pin.');return}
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
    if(!window.confirm('Remove this pin permanently?'))return;
    btn.disabled=true;
    try{const result=await window.DowntimeCentral.bulletinRemove(btn.dataset.bulletinRemove,version);pins=Array.isArray(result.pins)?result.pins:pins;version=Number(result.version)||version;message('Pin removed.');render()}
    catch(error){message(error.message||'Pin could not be removed.',true)}
    finally{btn.disabled=false}
  }});
  host.querySelectorAll('[data-bulletin-approve]').forEach(btn=>{btn.onclick=async()=>{
    if(!window.confirm('Approve this purchase request?'))return;
    btn.disabled=true;
    try{const result=await window.DowntimeCentral.bulletinApprove(btn.dataset.bulletinApprove,version);pins=Array.isArray(result.pins)?result.pins:pins;version=Number(result.version)||version;message('Purchase request approved.');render()}
    catch(error){message(error.message||'Purchase request could not be approved.',true)}
    finally{btn.disabled=false}
  }});
}
async function load(){
  if(window.YARDHUB_GITHUB_OFFLINE===true){message('OFFLINE · CACHED DATA · READ ONLY · NOT SAVED TO GITHUB',true);render();return}
  const result=await window.DowntimeCentral.state();
  pins=Array.isArray(result.payload?.bulletin?.pins)?result.payload.bulletin.pins:[];
  version=Number(result.version)||version;loaded=true;render();
}
function open(){
  const disabled=window.YARDHUB_ACTIVE_COMPANY?.disabledModules;
  if(Array.isArray(disabled)&&disabled.map(v=>String(v).toUpperCase()).includes('BULLETIN')){window.alert('BULLETIN is disabled for this company by the platform administrator.');return}
  const hub=$('yardHub');if(!hub||hub.hidden)return;
  const show=()=>{ensureWorkspace();document.querySelectorAll('.yard-hub-inner>.yard-hero,.yard-hub-inner>.yard-modules-heading,.yard-hub-inner>.yard-grid,.yard-hub-inner>footer.yard-hub-footer').forEach(x=>x.hidden=true);$('bulletinWorkspace').hidden=false;window.scrollTo({top:0,behavior:'instant'});return load().catch(e=>message(e.message,true))};
  if(typeof window.YARDHUB_OPEN_MODULE==='function')window.YARDHUB_OPEN_MODULE('bulletin',show).catch(()=>{});
  else show();
}
window.BULLETIN={open,showHome,render,load};
})();

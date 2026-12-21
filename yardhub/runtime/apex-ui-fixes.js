/* APEX UI fixes 2026-12-17 — shared behaviour layer.
   P0-1: a refusal must be visible where the user is looking. Any status
   message written behind an open pop-up is mirrored into that pop-up.
   P1-8: confirm focus trap/return, labels, aria-invalid.
   P2-12: unsaved-changes guard, disabled reasons in words, KPI tiles. */
(function(){
'use strict';
var MODAL_SEL='[role="dialog"],[role="alertdialog"],.gatelog-modal,.staff-modal-backdrop,.crew-switchboard-backdrop,.yardhub-confirm-box,.modal.show';
function visible(el){
  if(!el||el.hidden)return false;
  var s=getComputedStyle(el);
  if(s.display==='none'||s.visibility==='hidden')return false;
  var r=el.getBoundingClientRect();
  return r.width>0&&r.height>0;
}
function openModals(){
  return Array.prototype.filter.call(document.querySelectorAll(MODAL_SEL),function(el){return visible(el)&&el.id!=='yardhub-github-connect-overlay'&&el.id!=='yardhubBootSplash'})
    .sort(function(a,b){
      var za=parseInt(getComputedStyle(a).zIndex,10)||0;
      var zb=parseInt(getComputedStyle(b).zIndex,10)||0;
      if(za!==zb)return za-zb;
      return (a.compareDocumentPosition(b)&Node.DOCUMENT_POSITION_FOLLOWING)?-1:1;
    });
}
function modalBody(modal){
  return modal.querySelector('.gatelog-modal-window,.staff-modal,.crew-switchboard-modal,.yardhub-confirm-box,.modal-content,section,form')||modal;
}
function mirrorStatus(text,isError,sourceNode){
  text=String(text||'').trim();
  if(!text)return false;
  var modals=openModals();
  if(!modals.length)return false;
  var top=modals[modals.length-1];
  if(sourceNode&&top.contains(sourceNode))return false;
  var body=modalBody(top);
  var line=body.querySelector(':scope > .apex-modal-status');
  if(!line){
    line=document.createElement('div');
    line.className='apex-modal-status';
    line.setAttribute('role','status');
    line.setAttribute('aria-live','polite');
    var head=body.querySelector(':scope > header,:scope > .gatelog-modal-head,:scope > .staff-modal-head');
    if(head&&head.nextSibling)body.insertBefore(line,head.nextSibling);
    else body.insertBefore(line,body.firstChild);
  }
  line.textContent=text;
  line.classList.toggle('error',!!isError);
  line.hidden=false;
  try{line.scrollIntoView({block:'nearest'});}catch(e){}
  return true;
}
window.YardhubApex={mirrorStatus:mirrorStatus,openModals:openModals};
/* Pages without the shared dialog still get a confirm, never a silent remove. */
if(!window.yardhubConfirm)window.yardhubConfirm=function(o){return Promise.resolve(window.confirm((o&&o.body)||(o&&o.title)||'Are you sure?'))};
if(!window.yardhubAlert)window.yardhubAlert=function(m){window.alert(String(m));return Promise.resolve()};

/* Mirror any status node written behind an open pop-up (class fix). */
var lastSeen=new WeakMap();
function watchStatus(node){
  if(!node||node.classList.contains('apex-modal-status'))return;
  var text=(node.textContent||'').trim();
  if(!text||lastSeen.get(node)===text)return;
  lastSeen.set(node,text);
  var isError=node.classList.contains('error')||node.dataset.state==='error'||
    /not saved|could not|unable|failed|error|ask your manager|only |must |required|choose |select |enter |type /i.test(text);
  mirrorStatus(text,isError,node);
}
var statusObserver=new MutationObserver(function(records){
  records.forEach(function(r){
    var n=r.target.nodeType===1?r.target:r.target.parentElement;
    var host=n&&n.closest?n.closest('[role="status"],[role="alert"],.gatelog-message,.yard-hub-settings-status,#staffAdminMsg,#authMsg'):null;
    if(host)watchStatus(host);
  });
});
function startObservers(){
  statusObserver.observe(document.body,{subtree:true,childList:true,characterData:true});
  enhance(document);
  new MutationObserver(function(records){
    records.forEach(function(r){
      r.addedNodes.forEach(function(n){if(n.nodeType===1)enhance(n);});
    });
    confirmFocusCheck();
  }).observe(document.body,{childList:true,subtree:true});
}

/* Labels, aria-invalid, disabled reasons, KPI tiles (P1-8, P2-12). */
function humanise(id){
  return String(id||'').replace(/([a-z])([A-Z])/g,'$1 $2').replace(/[-_]+/g,' ').trim();
}
function enhance(root){
  if(!root.querySelectorAll)return;
  root.querySelectorAll('input,select,textarea').forEach(function(el){
    if(el.type==='hidden')return;
    var labelled=el.getAttribute('aria-label')||el.getAttribute('aria-labelledby')||
      (el.id&&document.querySelector('label[for="'+CSS.escape(el.id)+'"]'))||el.closest('label');
    if(!labelled){
      var name=el.getAttribute('placeholder')||humanise(el.id||el.name);
      if(name)el.setAttribute('aria-label',name);
    }
  });
  root.querySelectorAll('button').forEach(function(b){
    var t=(b.textContent||'').trim();
    if(!b.getAttribute('aria-label')&&(t==='×'||t==='✕'||t==='✖'))b.setAttribute('aria-label','Close');
    if(!b.getAttribute('aria-label')&&(t==='⌫'||b.dataset.key==='back'))b.setAttribute('aria-label','Delete last digit');
    if(b.disabled&&b.title&&!b.nextElementSibling?.classList?.contains('apex-disabled-reason')){
      var note=document.createElement('span');
      note.className='apex-disabled-reason';
      note.textContent=b.title;
      b.after(note);
    }
  });
  root.querySelectorAll('[data-tile-filter],[data-kpi-filter],[data-status-pop]').forEach(function(tile){
    if(tile.tagName==='BUTTON'||tile.getAttribute('role'))return;
    tile.setAttribute('role','button');
    tile.setAttribute('tabindex','0');
    if(!tile.getAttribute('aria-label')){
      var label=(tile.textContent||'').trim().replace(/\s+/g,' ');
      if(label)tile.setAttribute('aria-label','Show '+label);
    }
  });
}
document.addEventListener('keydown',function(e){
  var tile=e.target.closest&&e.target.closest('[data-tile-filter],[data-kpi-filter],[data-status-pop]');
  if(tile&&tile.getAttribute('role')==='button'&&(e.key==='Enter'||e.key===' ')){
    e.preventDefault();tile.click();
  }
});
document.addEventListener('invalid',function(e){
  if(e.target.setAttribute)e.target.setAttribute('aria-invalid','true');
},true);
document.addEventListener('input',function(e){
  var el=e.target;
  if(el.removeAttribute&&el.validity&&el.validity.valid)el.removeAttribute('aria-invalid');
  var modal=el.closest&&el.closest(MODAL_SEL);
  if(modal&&visible(modal))modal.dataset.apexDirty='1';
},true);
document.addEventListener('change',function(e){
  var modal=e.target.closest&&e.target.closest(MODAL_SEL);
  if(modal&&visible(modal))modal.dataset.apexDirty='1';
},true);
document.addEventListener('submit',function(e){
  var modal=e.target.closest&&e.target.closest(MODAL_SEL);
  if(modal)delete modal.dataset.apexDirty;
},true);

/* Unsaved-changes guard on pop-up close (P2-12). Save-type buttons clear
   the dirty flag; closing a dirty pop-up asks first. */
var bypassClose=false;
document.addEventListener('click',function(e){
  var btn=e.target.closest&&e.target.closest('button');
  if(btn&&/^(save|add|confirm|update|create|apply|done|lock)/i.test((btn.textContent||'').trim())){
    var m=btn.closest(MODAL_SEL);
    if(m)delete m.dataset.apexDirty;
  }
  if(bypassClose)return;
  var closer=e.target.closest&&e.target.closest('[data-popup-close],[data-modal-close],[data-status-close],[data-booking-close],.gatelog-modal-close,#smClose,#crewSwitchboardClose');
  if(!closer)return;
  var modal=closer.closest(MODAL_SEL);
  if(!modal||modal.dataset.apexDirty!=='1')return;
  e.preventDefault();e.stopPropagation();e.stopImmediatePropagation();
  var ask=window.yardhubConfirm
    ?window.yardhubConfirm({title:'Leave without saving?',body:'You changed something in this pop-up and it has not been saved. Leave and lose those changes?',confirmLabel:'LEAVE WITHOUT SAVING',danger:true})
    :Promise.resolve(window.confirm('Leave without saving?'));
  Promise.resolve(ask).then(function(ok){
    if(!ok)return;
    delete modal.dataset.apexDirty;
    bypassClose=true;
    try{closer.click();}finally{bypassClose=false;}
  });
},true);

/* Confirm dialog: focus trap, focus return, labelledby (P1-8). */
var confirmReturnFocus=null,confirmOpen=false;
function confirmFocusCheck(){
  var box=document.querySelector('.yardhub-confirm-box');
  var isOpen=!!(box&&visible(box));
  if(isOpen&&!confirmOpen){
    confirmOpen=true;
    confirmReturnFocus=document.activeElement;
    var title=box.querySelector('h1,h2,h3,.yardhub-confirm-title,strong');
    if(title){
      if(!title.id)title.id='yardhubConfirmTitle';
      box.setAttribute('aria-labelledby',title.id);
    }
    var cancel=box.querySelector('[data-confirm-cancel],button:not([data-confirm-ok])');
    if(cancel&&document.activeElement!==cancel&&!box.contains(document.activeElement))cancel.focus();
  }else if(!isOpen&&confirmOpen){
    confirmOpen=false;
    if(confirmReturnFocus&&document.contains(confirmReturnFocus)){
      try{confirmReturnFocus.focus();}catch(e){}
    }
    confirmReturnFocus=null;
  }
}
document.addEventListener('keydown',function(e){
  if(e.key!=='Tab')return;
  var box=document.querySelector('.yardhub-confirm-box');
  if(!box||!visible(box))return;
  var focusables=Array.prototype.filter.call(
    box.querySelectorAll('button,input,select,textarea,[tabindex]'),
    function(el){return !el.disabled&&visible(el);});
  if(!focusables.length)return;
  var first=focusables[0],last=focusables[focusables.length-1];
  if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus();}
  else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus();}
},true);

if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',startObservers);
else startObservers();
})();

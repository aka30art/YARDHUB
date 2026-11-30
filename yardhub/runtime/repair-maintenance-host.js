/* WS PILOT: R&M opens inside WS PILOT, like DOWNTIME and GATELOG.
   Opening R&M from the hub no longer loads a separate page. The hub is hidden and R&M is shown
   in the same page, in a full-screen frame that uses this page's one GitHub connection and USER
   session (repair-maintenance-embed.js). HOME / Return to WS PILOT hides R&M and shows the hub
   again without a reload. R&M's own page is loaded on the first open only, so the hub itself does
   not get slower; later opens reuse it. A reload of the app always lands on the hub.
   A bookmark of repair-maintenance.html lands here (index.html#open=repair-maintenance) and opens
   R&M once the hub is shown after sign-in. */
(()=>{
  'use strict';
  const FRAME_SRC='repair-maintenance.html?embedded=1';
  const READY_TIMEOUT_MS=20000;
  const DEEP_LINK='#open=repair-maintenance';
  let frame=null,ready=null,resolveReady=null,pendingDeepLink=false;
  try{
    if(location.hash===DEEP_LINK){pendingDeepLink=true;history.replaceState(null,'',location.pathname+location.search)}
  }catch{pendingDeepLink=false}
  const $=id=>document.getElementById(id);
  function workspace(){
    let ws=$('rmWorkspace');
    if(!ws){ws=document.createElement('section');ws.id='rmWorkspace';ws.className='rm-workspace';ws.hidden=true;ws.setAttribute('aria-label','R&M — Repairs & Maintenance');document.body.appendChild(ws)}
    return ws;
  }
  function embed(){try{return frame?.contentWindow?.YARDHUB_RM_EMBED||null}catch{return null}}
  function ensureFrame(){
    if(frame&&frame.isConnected&&ready)return {ready,first:false};
    ready=new Promise(resolve=>{resolveReady=resolve});
    frame=document.createElement('iframe');
    frame.id='rmWorkspaceFrame';
    frame.className='rm-workspace-frame';
    frame.title='R&M — Repairs & Maintenance';
    frame.src=FRAME_SRC;
    workspace().appendChild(frame);
    return {ready,first:true};
  }
  function hideHub(){
    const hub=$('yardHub');if(hub){hub.hidden=true;hub.style.display='none'}
    const shell=document.querySelector('.shell');if(shell)shell.style.display='none';
  }
  async function open(){
    const ws=workspace();
    const {ready:loaded,first}=ensureFrame();
    hideHub();
    // R&M runs its own update check in its frame; the hidden hub's check pauses until HOME.
    try{window.YardHubAutoRefresh?.stop?.()}catch{}
    ws.hidden=false;
    document.body.classList.add('rm-workspace-open');
    window.scrollTo({top:0,behavior:'instant'});
    if(!first){try{await embed()?.shown?.()}catch(error){console.warn('R&M could not refresh on open.',error)}}
    let timer=null;
    await Promise.race([loaded,new Promise(resolve=>{timer=setTimeout(resolve,READY_TIMEOUT_MS)})]);
    clearTimeout(timer);
    try{frame?.focus()}catch{}
  }
  function hideWorkspace(){
    const ws=$('rmWorkspace');
    if(!ws||ws.hidden)return false;
    ws.hidden=true;
    document.body.classList.remove('rm-workspace-open');
    try{embed()?.hidden?.()}catch{}
    return true;
  }
  function resumeHubRefresh(){
    try{if(window.YARDHUB_GITHUB_OFFLINE!==true&&window.DowntimeCentral?.session&&typeof window.YARDHUB_START_HUB_REFRESH==='function')window.YARDHUB_START_HUB_REFRESH()}catch{}
  }
  function close(){
    hideWorkspace();
    resumeHubRefresh();
    if(typeof window.returnToYardHub==='function'){window.returnToYardHub();return}
    const hub=$('yardHub');if(hub){hub.hidden=false;hub.style.display='block'}
    window.dispatchEvent(new Event('yard-hub:shown'));
  }
  // Sign out (or another USER): drop the loaded R&M so nothing of the previous USER stays.
  function reset(){
    hideWorkspace();
    try{embed()?.hidden?.()}catch{}
    if(frame){frame.remove()}
    frame=null;ready=null;resolveReady=null;
  }
  function notifyReady(reason){if(resolveReady){resolveReady(reason||'ready')}}
  window.YARDHUB_RM_HOST=Object.freeze({open,close,reset,notifyReady,get frame(){return frame}});
  // Whenever WS PILOT itself is shown (HOME from any module, sign-in), R&M is not on screen.
  window.addEventListener('yard-hub:shown',()=>{
    if(hideWorkspace())resumeHubRefresh();
    if(!pendingDeepLink)return;
    const started=Date.now();
    const tryOpen=()=>{
      const button=$('launchRepairMaintenanceBtn'),hub=$('yardHub');
      if(!pendingDeepLink||!hub||hub.hidden)return;
      if(button&&!button.disabled&&button.dataset.busy!=='true'){pendingDeepLink=false;button.click();return}
      if(15000>Date.now()-started)setTimeout(tryOpen,200);else pendingDeepLink=false;
    };
    setTimeout(tryOpen,0);
  });
})();

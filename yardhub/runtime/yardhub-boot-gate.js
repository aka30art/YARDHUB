/* WS PILOT loading screen ("Opening WS PILOT…", #yardhubBootSplash + yardhub-connect.css).
   Loaded synchronously in <head>, straight after yardhub-storage-scope.js, by every page that
   has the splash (index.html and repair-maintenance.html), so it is decided before the first
   paint and no sign-in card, empty layout or placeholder can flash underneath it.

   Full-page load: when this tab has a saved data connection or company session to restore, show
   only the neutral "Opening WS PILOT…" screen until the destination (WS PILOT, the PIN screen
   when no USER session can be resumed, or the module page) is ready. Otherwise keep the page
   blank until the GitHub bootstrap decides which sign-in screen is actually needed, so the
   default connect card never flashes. Every exit calls YARDHUB_BOOT_REVEAL(); a safety timeout
   reveals the page anyway.

   Opening a module from WS PILOT (GATELOG, DOWNTIME, R&M) shows the same splash with
   YARDHUB_OPEN_MODULE(name, work) until the module is ready, then reveals it the same way. */
(function(){
  var root=document.documentElement,booting=false,holding=false;
  var SAFETY_MS=22000,MODULE_MIN_MS=400;
  try{
    var scope=window.YARDHUB_STORAGE_SCOPE;
    var company=scope&&(scope.getBase(localStorage,"company-session:v1")||scope.getBase(sessionStorage,"company-session:v1"));
    var connection=localStorage.getItem("yardhub:github-data-connection:v1");
    booting=Boolean(company||connection);
  }catch(error){booting=false}
  root.classList.add(booting?"yardhub-booting":"yardhub-connect-pending");
  var timer=setTimeout(function(){reveal("timeout")},SAFETY_MS);
  function reveal(reason){
    clearTimeout(timer);
    holding=false;
    if(!root.classList.contains("yardhub-booting")&&!root.classList.contains("yardhub-connect-pending"))return;
    root.classList.remove("yardhub-booting","yardhub-connect-pending");
    root.dataset.yardhubBoot=String(reason||"ready");
  }
  // Show the splash again (opening a module from WS PILOT). Same element, same reveal.
  function hold(reason){
    clearTimeout(timer);
    holding=true;
    root.classList.remove("yardhub-connect-pending");
    root.classList.add("yardhub-booting");
    root.dataset.yardhubBoot="opening:"+String(reason||"module");
    timer=setTimeout(function(){reveal("timeout")},SAFETY_MS);
  }
  // Resolves once the layout behind the splash has been committed and the fonts it asked for
  // have loaded (bounded), so headings do not pop in after the reveal.
  function frames(){
    return new Promise(function(resolve){
      if(typeof requestAnimationFrame!=="function")return resolve();
      requestAnimationFrame(function(){requestAnimationFrame(function(){resolve()})});
    });
  }
  function painted(){
    return frames().then(function(){
      var fonts=document.fonts&&document.fonts.ready;
      if(!fonts||document.fonts.status==="loaded")return;
      return Promise.race([fonts.catch(function(){}),new Promise(function(resolve){setTimeout(resolve,3000)})]).then(frames);
    });
  }
  // Runs work() behind the splash (synchronously first, so module state is set before this
  // returns), waits for its promise, then reveals once the module's layout has been committed.
  // A short minimum keeps a fast module from flickering the splash for a single frame.
  function openModule(name,work){
    hold(name);
    var started=Date.now(),result;
    try{result=typeof work==="function"?work():undefined}
    catch(error){reveal(name+"-error");throw error}
    return Promise.resolve(result).then(function(value){return {ok:true,value:value}},function(error){return {ok:false,error:error}}).then(function(outcome){
      var wait=Math.max(0,MODULE_MIN_MS-(Date.now()-started));
      return new Promise(function(resolve){setTimeout(resolve,wait)}).then(painted).then(function(){
        reveal(outcome.ok?name:name+"-error");
        if(!outcome.ok)throw outcome.error;
        return outcome.value;
      });
    });
  }
  // Back/forward cache: a page left behind a module splash (R&M opens its own page) is shown
  // again as it was before the module was opened.
  window.addEventListener("pageshow",function(event){if(event.persisted&&holding)reveal("pageshow")});
  window.YARDHUB_BOOT_REVEAL=reveal;
  window.YARDHUB_BOOT_HOLD=hold;
  window.YARDHUB_BOOT_PAINTED=painted;
  window.YARDHUB_OPEN_MODULE=openModule;
})();

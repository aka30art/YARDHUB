/* WS PILOT: R&M page start-up, loaded right after yardhub-boot-gate.js.
   Inside WS PILOT (repair-maintenance.html?embedded=1 in the hub page's R&M frame): use the hub
   page's GitHub connection, services and USER session instead of connecting a second time.
   Opened on its own (bookmark or old link): go to WS PILOT, which opens R&M after sign-in,
   because the USER + PIN session lives only in the WS PILOT page. */
(function(){
  'use strict';
  var host=null;
  try{
    if(window.parent&&window.parent!==window&&/(^|[?&])embedded=1(&|$)/.test(location.search.slice(1))&&window.parent.location.origin===location.origin&&window.parent.YARDHUB_RM_HOST)host=window.parent;
  }catch(error){host=null}
  if(!host){
    if(window.top===window){location.replace('index.html#open=repair-maintenance');}
    return;
  }
  window.__YARDHUB_RM_EMBEDDED__=true;
  // Every R&M service call goes through the hub page's in-browser GitHub services.
  window.fetch=function(input,init){
    if(input&&typeof input==='object'&&!(input instanceof URL)&&typeof input.url==='string'){
      try{return host.fetch(new host.Request(input),init)}catch(error){return host.fetch(input.url,init)}
    }
    return host.fetch(input,init);
  };
  ['DOWNTIME_CENTRAL_API','CENTRAL_CONFIG_ADMIN_API','GATELOG_API','PHOTO_EVIDENCE_API','REPAIR_MAINTENANCE_API','SPECTATOR_READ_API','YARD_HUB_SETTINGS_API','DOWNTIME_CENTRAL_API_KEY'].forEach(function(key){if(host[key])window[key]=host[key]});
  ['YARDHUB_GITHUB_STORE','YARDHUB_GITHUB_RUNTIME','YARDHUB_GITHUB_CONNECTED','YARDHUB_GITHUB_OFFLINE','YARDHUB_ACTIVE_COMPANY','YARDHUB_GITHUB_REFRESH','YARDHUB_GITHUB_READY','__YARDHUB_GITHUB_OFFLINE__'].forEach(function(key){
    try{Object.defineProperty(window,key,{configurable:true,get:function(){return host[key]},set:function(){}})}catch(error){/* keep the page's own value */}
  });
  window.YARDHUB_WHEN_CONNECTED=function(){return host.YARDHUB_WHEN_CONNECTED?host.YARDHUB_WHEN_CONNECTED():Promise.resolve(true)};
  // Tell WS PILOT when R&M is ready to be shown (the same moment the R&M splash would lift).
  var reveal=window.YARDHUB_BOOT_REVEAL;
  window.YARDHUB_BOOT_REVEAL=function(reason){
    var result=typeof reveal==='function'?reveal.apply(this,arguments):undefined;
    try{host.YARDHUB_RM_HOST.notifyReady(reason)}catch(error){/* WS PILOT reveals after its own timeout */}
    return result;
  };
  window.YARDHUB_RM_RETURN_TO_HUB=function(){try{host.YARDHUB_RM_HOST.close()}catch(error){host.location.assign('index.html')}};
})();

(()=>{
  'use strict';
  const API=window.REPAIR_MAINTENANCE_API||'https://github-native.invalid/functions/v1/repair-maintenance-api';
  const KEY='github-native-local';
  const $=id=>document.getElementById(id);
  async function checkAccess(){
    const session=window.DowntimeCentral?.session;
    if(!session?.token)throw new Error('Your WS PILOT session has expired. Sign in again.');
    const response=await fetch(API,{method:'POST',headers:{'Content-Type':'application/json','apikey':KEY,'x-downtime-session':session.token},body:JSON.stringify({action:'access'})});
    let data={};try{data=await response.json()}catch{}
    if(!response.ok)throw new Error(data.error||'R&M access is not enabled for this account.');
    if(data.permissions?.canAccessYardHub!==true||data.permissions?.canAccessRepairMaintenance!==true)throw new Error('R&M access is not enabled for this account.');
    return data;
  }
  function applyAccess(allowed,message=''){
    const button=$('launchRepairMaintenanceBtn'),status=$('yardRepairStatus');
    if(button){button.disabled=!allowed;button.classList.toggle('yard-tile-locked',!allowed);button.classList.toggle('yard-tile-active',allowed)}
    if(status)status.textContent=allowed?'LIVE APPLICATION':(message?'ACCESS RESTRICTED':'CHECKING ACCESS');
  }
  function platformDisabled(){const list=window.YARDHUB_ACTIVE_COMPANY?.disabledModules;return Array.isArray(list)&&list.map(v=>String(v).toUpperCase()).includes('R&M')}
  async function refreshAccess(){
    if(platformDisabled()){applyAccess(false,'disabled');const status=$('yardRepairStatus');if(status)status.textContent='DISABLED BY PLATFORM ADMIN';return}
    applyAccess(false,'');
    try{await checkAccess();applyAccess(true)}
    catch(error){applyAccess(false,error.message)}
  }
  async function openRM(){
    if(platformDisabled()){window.alert('R&M is disabled for this company by the platform administrator.');return}
    const button=$('launchRepairMaintenanceBtn'),status=$('yardRepairStatus');
    if(button?.dataset.busy==='true')return;
    if(button){button.dataset.busy='true';button.disabled=true}
    if(status)status.textContent='CHECKING ACCESS…';
    // R&M opens inside WS PILOT (repair-maintenance-host.js), like DOWNTIME and GATELOG: the WS PILOT
    // splash stays up while access is checked and R&M is laid out, then R&M is revealed. No page load.
    const host=window.YARDHUB_RM_HOST;
    if(!host){
      window.YARDHUB_BOOT_HOLD?.('repair-maintenance');
      try{await checkAccess();window.location.assign('repair-maintenance.html')}
      catch(error){window.YARDHUB_BOOT_REVEAL?.('repair-maintenance-denied');applyAccess(false,error.message);window.alert(error.message||'Unable to open R&M.')}
      finally{if(button)button.dataset.busy='false'}
      return;
    }
    const work=async()=>{await checkAccess();await host.open();if(status)status.textContent='LIVE APPLICATION';if(button)button.disabled=false};
    try{if(typeof window.YARDHUB_OPEN_MODULE==='function')await window.YARDHUB_OPEN_MODULE('repair-maintenance',work);else await work()}
    catch(error){const ws=$('rmWorkspace');if(ws&&!ws.hidden)host.close();applyAccess(false,error.message);window.alert(error.message||'Unable to open R&M.')}
    finally{if(button)button.dataset.busy='false'}
  }
  document.addEventListener('DOMContentLoaded',()=>{
    const button=$('launchRepairMaintenanceBtn');
    if(button){button.addEventListener('click',openRM);button.disabled=true}
    window.addEventListener('yard-hub:shown',refreshAccess);
    const hub=$('yardHub');if(hub&&!hub.hidden)refreshAccess();
  });
})();

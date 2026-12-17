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

  const API=window.REPAIR_MAINTENANCE_API||'https://github-native.invalid/functions/v1/repair-maintenance-api';
  const API_KEY=window.DOWNTIME_CENTRAL_API_KEY||'';
  const MACHINES=[
    {key:'KIVERCO_PICKING_LINE',label:'KIVERCO \u2013 PICKING LINE',sub:'CONVEYOR & SORTING SYSTEM',icon:'assets/rm-icons/kiverco.svg'},
    {key:'TANNA_SHREDDER',label:'TANNA \u2013 SHREDDER',sub:'SHREDDING EQUIPMENT',icon:'assets/rm-icons/tanna.svg'},
    {key:'FORKLIFT',label:'FORKLIFT',sub:'FORKLIFT FLEET',icon:'assets/rm-icons/forklift.svg'},
    {key:'TELEHANDLER',label:'TELEHANDLER',sub:'TELEHANDLER FLEET',icon:'assets/rm-icons/telehandler.svg'},
    {key:'EXCAVATORS_360',label:'360 EXCAVATORS',sub:'EXCAVATOR FLEET',icon:'assets/rm-icons/excavators_360.svg'},
    {key:'OTHER_EQUIPMENT',label:'OTHER EQUIPMENT',sub:'ADDITIONAL MACHINERY',icon:'assets/rm-icons/other_equipment.svg'}
  ];
  const PRIORITIES=['HIGH','MEDIUM','LOW'];
  const STATUSES=['OPEN','PERM. FIX','SOLVED'];
  const $=id=>document.getElementById(id);
  let access=null,currentMachine=null,currentAsset=null,currentFault=null,allEquipmentMode=false,faults=[],machinePresets=[],machineModels=[],machineSettings={model_dropdown_enabled:true,asset_selector_enabled:true,registration_enabled:true},modelDropdownDraft=true,assetSelectorDraft=true,registrationDraft=true,assets=[],settingsAssets=[],settingsSelectedAssetId='',unassignedCount=0,unassignedMode=false,editingAssetId=null,editingAssetRecord=null,assetEditorFromSettings=false,assetEditorDashboardVisible=false,busy=false,exportOffset=0,exportsLoading=false,previewReport=null,previewDataUrl=null,pdfExportBlobs={};
  const sessionToken=()=>window.DowntimeCentral?.session?.token||'';
  const headers=()=>({'Content-Type':'application/json','apikey':API_KEY,'x-downtime-session':sessionToken()});
  async function api(action,body={},timeoutMs=15000){
    if(!sessionToken())throw new Error('Your WS PILOT session has expired. Return to WS PILOT and sign in again.');
    const controller=new AbortController();const timeout=setTimeout(()=>controller.abort(),timeoutMs);let response;try{response=await fetch(API,{method:'POST',headers:headers(),body:JSON.stringify({action,...body}),signal:controller.signal})}catch(error){if(error.name==='AbortError')throw new Error('R&M request timed out after '+Math.ceil(timeoutMs/1000)+' seconds. Check your connection and retry.');throw new Error('Session verification could not reach the R&M service. Check your connection and retry.')}finally{clearTimeout(timeout)}
    let data={};try{data=await response.json()}catch{}
    if(!response.ok)throw new Error(data.error||`R&M request failed (${response.status}).`);
    return data;
  }
  function say(message,target='dashboardStatus',kind=''){
    const el=$(target);if(!el)return;el.hidden=false;el.textContent=message;el.className='statusbar'+(kind?' '+kind:'');if(window.YardhubApex)window.YardhubApex.mirrorStatus(message,kind==='error',el);
  }
  function clearStatus(target){const el=$(target);if(!el)return;el.textContent='';el.className='statusbar';el.hidden=true;}
  function safe(value){return String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
  function machine(key){return MACHINES.find(m=>m.key===key)||MACHINES[0]}
  function openCustomCategory(category){
    $('customCategoryTitle').textContent=category.label||'MACHINERY CATEGORY';
    $('customCategoryDescription').textContent=category.sub||'CUSTOM R&M CATEGORY';
    $('customCategoryStatus').textContent='“'+(category.label||'This category')+'” is registered in the application structure, but it does not yet have a dedicated machine data type or operational workflow. Existing machine records, reports and permissions remain unchanged.';
    setView('customCategoryView');
  }
  function applyMachineCategoryConfig(categories){
    if(!Array.isArray(categories)||!categories.length)return;
    const existing=new Map(MACHINES.map(item=>[item.key,item]));
    const ordered=categories.slice().sort((a,b)=>Number(a.order)-Number(b.order));
    const next=ordered.map(category=>{
      const item=existing.get(category.key)||{key:category.key,icon:category.icon||'assets/rm-icons/other_equipment.svg'};
      item.label=category.label;item.sub=category.sub||'';item.icon=category.icon||item.icon;item.enabled=category.enabled!==false;item.kind=category.kind||'native';item.order=Number(category.order)||0;
      return item;
    });
    MACHINES.splice(0,MACHINES.length,...next);
    const grid=$('machineGrid');
    if(grid){
      grid.querySelectorAll('[data-custom-category="true"]').forEach(button=>button.remove());
      const nativeButtons=new Map(Array.from(grid.querySelectorAll('.machine-card[data-machine]:not([data-custom-category])')).map(button=>[button.dataset.machine,button]));
      ordered.forEach(category=>{
        let button;
        if(category.kind==='custom'){
          button=document.createElement('button');button.type='button';button.className='machine-card';button.dataset.machine=category.key;button.dataset.customCategory='true';
          const art=document.createElement('span');art.className='machine-art';const icon=document.createElement('span');icon.className='rm-custom-category-icon';icon.textContent=String(category.label||'').trim().split(/\\s+/).map(part=>part[0]||'').join('').slice(0,2).toUpperCase();art.append(icon);
          const copy=document.createElement('span');copy.className='machine-copy';const title=document.createElement('strong');title.textContent=category.label;const description=document.createElement('small');description.textContent=category.sub||'CUSTOM MACHINERY CATEGORY';const open=document.createElement('span');open.className='machine-open';open.textContent='OPEN WORKSPACE →';copy.append(title,description,open);button.append(art,copy);
          button.addEventListener('click',()=>openCustomCategory(category));
        }else button=nativeButtons.get(category.key);
        if(!button)return;
        button.hidden=category.enabled===false;
        const title=button.querySelector('strong'),description=button.querySelector('small');
        if(title)title.textContent=category.label;if(description)description.textContent=category.sub||'';
        grid.append(button);
      });
      nativeButtons.forEach((button,key)=>{if(!ordered.some(category=>category.key===key))button.hidden=true});
    }
    const settingsGrid=$('settingsMachineGrid');
    if(settingsGrid){
      const buttons=new Map(Array.from(settingsGrid.querySelectorAll('.machine-card[data-settings-machine]')).map(button=>[button.dataset.settingsMachine,button]));
      ordered.filter(category=>category.kind!=='custom').forEach(category=>{
        const button=buttons.get(category.key);if(!button)return;
        button.hidden=category.enabled===false;
        const title=button.querySelector('strong'),description=button.querySelector('small');
        if(title)title.textContent=category.label;if(description)description.textContent=category.sub||'';
        settingsGrid.append(button);
      });
    }
    ['reportMachineType','pdfExportsMachineType'].forEach(id=>{
      const select=$(id);if(!select)return;
      ordered.filter(category=>category.kind!=='custom').forEach(category=>{
        const option=Array.from(select.options).find(item=>item.value===category.key);if(!option)return;
        option.textContent=category.label;option.hidden=category.enabled===false;select.append(option);
      });
    });
  }
  function priorityClass(value){return String(value||'LOW').toLowerCase()}
  function statusClass(value){return {'OPEN':'open','SOLVED':'solved','PERM. FIX':'perm-fix','IN PROGRESS':'in-progress','REPAIRED':'repaired'}[String(value||'').toUpperCase()]||'other'}
  function setView(id){['selectorView','settingsView','dashboardView','customCategoryView'].forEach(view=>$(view).hidden=view!==id);}
  let rmOverlayHistoryPushed=false;
  function showOverlay(id){const el=$(id);const wasOpen=!!el?.classList.contains('open');el?.classList.add('open');document.body.style.overflow='hidden';if(!wasOpen&&window.YARDHUB_MODAL_HISTORY&&!rmOverlayHistoryPushed){window.YARDHUB_MODAL_HISTORY.push();rmOverlayHistoryPushed=true}}
  function closeOverlay(id){$(id)?.classList.remove('open');if(!document.querySelector('.overlay.open')){document.body.style.overflow='';if(rmOverlayHistoryPushed){rmOverlayHistoryPushed=false;if(window.YARDHUB_MODAL_HISTORY)window.YARDHUB_MODAL_HISTORY.back()}}}
  document.addEventListener('keydown',e=>{if(e.key!=='Escape')return;const open=document.querySelector('.overlay.open');if(open)closeOverlay(open.id)});
  if(window.YARDHUB_MODAL_CLOSERS)window.YARDHUB_MODAL_CLOSERS.push(()=>{const open=document.querySelector('.overlay.open');if(open){const id=open.id;open.classList.remove('open');if(!document.querySelector('.overlay.open')){document.body.style.overflow='';rmOverlayHistoryPushed=false}return true}return false});
  function setBusy(value){busy=value;document.querySelectorAll('button').forEach(b=>{if(b.dataset.busyControl==='true')b.disabled=value})}
  function renderSelector(){setView('selectorView');$('selectorStatus').textContent='Select a machinery category to view its fault register.';}
  function canOpenMachineryConfiguration(){return access?.canReadRepairMaintenanceMachinery===true||access?.canAddRepairMaintenanceMachinery===true||access?.canEditRepairMaintenance===true||access?.canManageRepairMaintenanceMachinery===true||access?.canManageRepairMaintenancePresets===true;}
  function canManageRmsPresets(){return access?.canManageRepairMaintenancePresets===true;}
  function renderSettingsSelector(){if(!canOpenMachineryConfiguration()){say('R&M MACHINERY EDIT or R&M SETTINGS permission is required to manage configuration.','selectorStatus','error');return}setView('settingsView');$('settingsStatus').textContent='Select a machinery category to configure its R&M settings.';}
  async function openMachineSettings(key){
    if(!canOpenMachineryConfiguration()){say('R&M MACHINERY EDIT or R&M SETTINGS permission is required to manage machine settings.','settingsStatus','error');return}
    currentMachine=machine(key);machinePresets=[];machineModels=[];
    settingsSelectedAssetId=currentMachine.key===currentAsset?.machine_type?currentAsset.id:'';
    $('presetMachineTitle').textContent=currentMachine.label;
    setRmsSettingsTab('machinery');
    clearStatus('machineSettingsModalStatus');
    try{
      await Promise.all([refreshMachinePresets(),refreshMachineConfiguration()]);
      $('presetMachineTitle').textContent=currentMachine.label;
      showOverlay('presetsOverlay');
      say(currentMachine.label+' settings loaded.',machineSettingsStatusTarget(),'ok');
    }catch(error){say(error.message,'settingsStatus','error')}
  }
  function setRmsSettingsTab(tab='machinery'){
    const selected=tab==='area-parts'&&canManageRmsPresets()?'area-parts':'machinery';
    const areaPartsTab=$('rmsTabAreaParts');if(areaPartsTab)areaPartsTab.hidden=!canManageRmsPresets();
    document.querySelectorAll('[data-rms-tab]').forEach(button=>{
      const active=button.dataset.rmsTab===selected;
      button.classList.toggle('active',active);
      button.setAttribute('aria-selected',active?'true':'false');
      button.tabIndex=active?0:-1;
    });
    document.querySelectorAll('[data-rms-panel]').forEach(panel=>{panel.hidden=panel.dataset.rmsPanel!==selected});
  }
  function machineSettingsStatusTarget(){
    if($('presetsOverlay')?.classList.contains('open'))return 'machineSettingsModalStatus';
    return $('settingsView')&&!$('settingsView').hidden?'settingsStatus':'dashboardStatus';
  }
  function renderStats(){
    $('totalCount').textContent=faults.length;
    $('highCount').textContent=faults.filter(f=>f.priority==='HIGH').length;
    $('mediumCount').textContent=faults.filter(f=>f.priority==='MEDIUM').length;
    $('lowCount').textContent=faults.filter(f=>f.priority==='LOW').length;
  }
  function orderedFaults(){
    const list=[...faults],mode=$('sortSelect').value;
    const timestamp=fault=>{const value=Date.parse(fault.created_at||'');return Number.isFinite(value)?value:0};
    const newestFirst=(a,b)=>timestamp(b)-timestamp(a);
    if(mode==='priority')list.sort((a,b)=>PRIORITIES.indexOf(a.priority)-PRIORITIES.indexOf(b.priority)||newestFirst(a,b));
    else if(mode==='newest')list.sort(newestFirst);
    else if(mode==='oldest')list.sort((a,b)=>timestamp(a)-timestamp(b));
    return list;
  }
  function renderRows(){
    renderStats();const host=$('faultRows');host.replaceChildren();const list=orderedFaults();
    if(!list.length){const empty=document.createElement('div');empty.className='empty';empty.textContent='No faults or defects are currently recorded for this machine.';host.append(empty);return}
    list.forEach((fault,index)=>{
      const row=document.createElement('button');row.type='button';row.className='faultrow';row.setAttribute('aria-label',`Open fault ${fault.fault_name}, priority ${fault.priority}, status ${fault.status}`);
      const equipmentName=fault.equipment_name||assets.find(asset=>asset.id===fault.asset_id)?.name||(unassignedMode?'UNASSIGNED / LEGACY':currentAsset?.name||currentMachine?.label)||'—';
      row.innerHTML=`<span class="fault-card-top"><span class="rownum">${String(index+1).padStart(2,'0')}</span><span class="equipment-name">${safe(equipmentName)}</span><span class="fault-pills"><span class="priority-pill ${priorityClass(fault.priority)}">${safe(fault.priority)}</span><span class="status-pill ${statusClass(fault.status)}">${safe(fault.status)}</span></span></span><span class="fault-card-body"><span class="faultname">${safe(fault.fault_name)}</span><span class="description">${safe(fault.description)}</span></span>`;
      row.addEventListener('click',()=>openDetails(fault.id,index+1));host.append(row);
    });
  }
  function renderPresetSelect(){
    const select=$('newFaultName');if(!select)return;
    select.replaceChildren();
    const placeholder=document.createElement('option');placeholder.value='';placeholder.textContent='SELECT AREA / PART';placeholder.disabled=true;placeholder.selected=true;select.appendChild(placeholder);
    machinePresets.forEach(preset=>{const option=document.createElement('option');option.value=preset.id;option.textContent=preset.name;option.dataset.other=preset.is_other?'true':'false';select.appendChild(option)});
    setOtherAreaVisibility();
  }
  function selectedPreset(){return machinePresets.find(preset=>preset.id===$('newFaultName')?.value)||null}
  function setOtherAreaVisibility(){
    const other=selectedPreset()?.is_other===true,field=$('newFaultOtherField'),input=$('newFaultOther');
    if(field)field.hidden=!other;
    if(input){input.required=other;input.disabled=!other;if(!other)input.value=''}
  }
  async function refreshMachinePresets(){
    if(!currentMachine)return;
    const result=await api('preset-list',{machineType:currentMachine.key});
    machinePresets=Array.isArray(result.presets)?result.presets:[];
    renderPresetSelect();renderPresetManager();
  }
  async function refreshMachineConfiguration(){
    if(!currentMachine)return;
    const assetRequest=access?.canReadRepairMaintenanceMachinery===true
      ?api('asset-list',{machineType:currentMachine.key})
      :Promise.resolve({assets:[]});
    const [settingsResult,modelsResult,assetResult]=await Promise.all([
      api('settings-get',{machineType:currentMachine.key}),
      api('model-list',{machineType:currentMachine.key}),
      assetRequest
    ]);
    machineSettings=settingsResult.settings||{model_dropdown_enabled:true,asset_selector_enabled:true,registration_enabled:true};
    modelDropdownDraft=machineSettings.model_dropdown_enabled===true;
    assetSelectorDraft=machineSettings.asset_selector_enabled===true;
    registrationDraft=machineSettings.registration_enabled!==false;
    machineModels=Array.isArray(modelsResult.models)?modelsResult.models:[];
    settingsAssets=Array.isArray(assetResult.assets)?assetResult.assets:[];
    // Refresh also updates the dashboard's machine menu (same asset-list as opening the category).
    if(access?.canReadRepairMaintenanceMachinery===true){assets=settingsAssets.slice();unassignedCount=Number(assetResult.unassignedCount)||0}
    renderAssetSelect();
    const currentId=currentMachine.key===currentAsset?.machine_type?currentAsset.id:'';
    if(!settingsAssets.some(asset=>asset.id===settingsSelectedAssetId)){
      settingsSelectedAssetId=currentId&&settingsAssets.some(asset=>asset.id===currentId)?currentId:'';
    }
    const toggle=$('modelDropdownEnabled'),save=$('saveModelDropdownSettings');
    if(toggle)toggle.checked=modelDropdownDraft;
    if(save)save.disabled=true;
    const assetToggle=$('assetSelectorEnabled'),assetSave=$('saveAssetSelectorSettings');
    if(assetToggle)assetToggle.checked=assetSelectorDraft;
    if(assetSave)assetSave.disabled=true;
    const registrationToggle=$('registrationEnabled'),registrationSave=$('saveRegistrationSettings');
    if(registrationToggle)registrationToggle.checked=registrationDraft;
    if(registrationSave)registrationSave.disabled=true;
    renderMachineModelManager();
    renderSettingsAssetManager();
  }
  function renderSettingsAssetManager(){
    const section=$('settingsMachinerySection');
    if(!section)return;
    const canRead=access?.canReadRepairMaintenanceMachinery===true;
    const canEdit=access?.canEditRepairMaintenance===true;
    const canManage=access?.canDeleteRepairMaintenance===true;
    const canAdd=access?.canAddRepairMaintenanceMachinery===true;
    section.hidden=!(canRead||canAdd||canEdit||canManage);
    const add=$('settingsAddMachineryButton');
    if(add)add.hidden=!canAdd;
    ['settingsRegistrationSection','settingsModelDropdownSection','settingsAssetSelectorSection'].forEach(id=>{const option=$(id);if(option)option.hidden=!canManageRmsPresets();});
    const areaPartsTab=$('rmsTabAreaParts');if(areaPartsTab)areaPartsTab.hidden=!canManageRmsPresets();
  }
  function updateRegistrationSaveState(){
    const save=$('saveRegistrationSettings');
    if(save)save.disabled=registrationDraft===(machineSettings.registration_enabled!==false);
  }
  function handleRegistrationDraftChange(){
    if(access?.canManageRepairMaintenancePresets!==true)return;
    registrationDraft=$('registrationEnabled').checked;
    updateRegistrationSaveState();
    clearStatus('machineSettingsModalStatus');
  }
  async function saveAndConfirmMachineSettings(changes){
    if(!currentMachine)throw new Error('Select a machinery category before saving settings.');
    const fieldMap={modelDropdownEnabled:'model_dropdown_enabled',assetSelectorEnabled:'asset_selector_enabled',registrationEnabled:'registration_enabled'};
    const expected=Object.entries(changes).filter(([key,value])=>Object.prototype.hasOwnProperty.call(fieldMap,key)&&typeof value==='boolean');
    if(!expected.length)throw new Error('No valid machinery settings were supplied.');
    // The write response is returned only after the GitHub data transaction commits.
    await api('settings-update',{machineType:currentMachine.key,...changes});
    // Confirm against a new read from the private repository before showing success.
    const readback=await api('settings-get',{machineType:currentMachine.key});
    const persisted=readback?.settings;
    if(!persisted)throw new Error('GitHub accepted the settings request, but the private repository read-back returned no settings. Save is NOT confirmed.');
    for(const [key,value] of expected){
      if(persisted[fieldMap[key]]!==value)throw new Error('GitHub save could not be verified from the private repository ('+fieldMap[key]+'). The settings are NOT confirmed as saved. Refresh and retry.');
    }
    return persisted;
  }
  async function saveRegistrationSetting(){
    if(!currentMachine||access?.canManageRepairMaintenancePresets!==true)return;
    const button=$('saveRegistrationSettings');
    if(!button||registrationDraft===(machineSettings.registration_enabled!==false))return;
    button.disabled=true;button.textContent='SAVING…';
    try{
      machineSettings=await saveAndConfirmMachineSettings({registrationEnabled:registrationDraft});
      registrationDraft=machineSettings.registration_enabled!==false;
      $('registrationEnabled').checked=registrationDraft;
      updateRegistrationSaveState();
      say(registrationDraft?'Fleet Number / Registration field enabled for this category.':'Fleet Number / Registration field hidden for this category. Existing values are preserved.',machineSettingsStatusTarget(),'ok');
    }catch(error){updateRegistrationSaveState();say(error.message,machineSettingsStatusTarget(),'error')}
    finally{button.textContent='SAVE SETTINGS';updateRegistrationSaveState()}
  }
  function updateModelDropdownSaveState(){
    const save=$('saveModelDropdownSettings');
    if(save)save.disabled=modelDropdownDraft=== (machineSettings.model_dropdown_enabled===true);
  }
  function updateAssetSelectorVisibility(){
    const host=$('machineAssetControls');
    if(host)host.hidden=access?.canReadRepairMaintenanceMachinery!==true||machineSettings.asset_selector_enabled!==true;
  }
  function updateAssetSelectorSaveState(){
    const save=$('saveAssetSelectorSettings');
    if(save)save.disabled=assetSelectorDraft===(machineSettings.asset_selector_enabled===true);
  }
  async function saveAssetSelectorSetting(){
    if(!currentMachine||access?.canManageRepairMaintenancePresets!==true)return;
    const button=$('saveAssetSelectorSettings');
    if(!button||assetSelectorDraft===(machineSettings.asset_selector_enabled===true))return;
    button.disabled=true;button.textContent='SAVING…';
    try{
      machineSettings=await saveAndConfirmMachineSettings({assetSelectorEnabled:assetSelectorDraft});
      assetSelectorDraft=machineSettings.asset_selector_enabled===true;
      $('assetSelectorEnabled').checked=assetSelectorDraft;
      updateAssetSelectorVisibility();
      renderAssetSelect();
      updateAssetSelectorSaveState();
      const activeCount=assets.filter(asset=>asset.status==='ACTIVE').length;
      if(!assetSelectorDraft&&!currentAsset&&activeCount>1){
        setRegisterMessage('The registered-machine menu is disabled in CONFIGURATION. Enable it to choose an individual machine and open its fault register.');
      }else if(assetSelectorDraft&&!currentAsset&&activeCount>1){
        setRegisterMessage('Select a registered machine from the dropdown to view its own fault register.');
      }
      say(assetSelectorDraft?'Registered-machine menu saved: ENABLED. The dashboard selector is visible.':'Registered-machine menu saved: DISABLED. The dashboard selector is hidden.',machineSettingsStatusTarget(),'ok');
    }catch(error){
      updateAssetSelectorSaveState();
      say(error.message,machineSettingsStatusTarget(),'error');
    }finally{
      button.textContent='SAVE SETTINGS';
      updateAssetSelectorSaveState();
    }
  }
  async function saveModelDropdownSetting(){
    if(!currentMachine||access?.canManageRepairMaintenancePresets!==true)return;
    const button=$('saveModelDropdownSettings');
    if(!button||modelDropdownDraft===(machineSettings.model_dropdown_enabled===true))return;
    button.disabled=true;button.textContent='SAVING…';
    try{
      machineSettings=await saveAndConfirmMachineSettings({modelDropdownEnabled:modelDropdownDraft});
      modelDropdownDraft=machineSettings.model_dropdown_enabled===true;
      $('modelDropdownEnabled').checked=modelDropdownDraft;
      renderAssetSelect();
      updateModelDropdownSaveState();
      say(modelDropdownDraft?'Individual machinery scroll-down menu ENABLED for this category.':'Individual machinery scroll-down menu DISABLED for this category; the menu is hidden.',machineSettingsStatusTarget(),'ok');
    }catch(error){
      updateModelDropdownSaveState();
      say(error.message,machineSettingsStatusTarget(),'error');
    }finally{
      button.textContent='SAVE SETTINGS';
      updateModelDropdownSaveState();
    }
  }
  function renderMachineModelManager(){
    const host=$('machineModelItems');if(!host)return;host.replaceChildren();
    const canRead=access?.canReadRepairMaintenanceMachinery===true;
    const canEdit=access?.canEditRepairMaintenance===true;
    const canManage=access?.canDeleteRepairMaintenance===true;
    if(canRead)settingsAssets.filter(asset=>asset.status==='ACTIVE').forEach(asset=>{
      const row=document.createElement('div');row.className='rms-unified-asset-row';
      const copy=document.createElement('div');copy.className='rms-unified-asset-copy';
      const name=document.createElement('strong');name.textContent=asset.make_model||asset.name||'UNNAMED MACHINE';copy.appendChild(name);
      const meta=document.createElement('small');meta.textContent=[asset.asset_code,asset.make_model].filter(Boolean).join(' · ')||'REGISTERED MACHINE';copy.appendChild(meta);row.appendChild(copy);
      if(canEdit){
        const edit=document.createElement('button');edit.type='button';edit.className='btn compact';edit.textContent='EDIT';edit.addEventListener('click',()=>openAssetEditor(asset));row.appendChild(edit);
      }
      if(canManage){
        const remove=document.createElement('button');remove.type='button';remove.className='btn danger compact';remove.textContent='DELETE';remove.setAttribute('aria-label','Delete '+(asset.make_model||asset.name||'machine'));remove.addEventListener('click',()=>deleteRegisteredMachine(asset));row.appendChild(remove);
      }
      host.appendChild(row);
    });
    if(!host.children.length){const empty=document.createElement('p');empty.className='empty';empty.textContent='No registered machines have been added for this category yet.';host.appendChild(empty)}
  }
  async function deleteRegisteredMachine(asset){
    if(!currentMachine||!asset){say('Select a machinery category and machine before deleting.','machineSettingsModalStatus','error');return}
    if(access?.canDeleteRepairMaintenance!==true){say('You do not have MANAGE access to permanently delete R&M Machinery.','machineSettingsModalStatus','error');return}
    const name=asset.make_model||asset.name||'this machine';
    if(!(await window.yardhubConfirm({title:'Permanently delete this machine?',body:'Permanently delete “'+name+'” from '+currentMachine.label+'? This is only allowed when the machine has no linked fault history. Machines with history must be archived instead.',confirmLabel:'PERMANENTLY DELETE',danger:true})))return;
    try{
      await api('asset-delete',{machineType:currentMachine.key,assetId:asset.id});
      if(settingsSelectedAssetId===asset.id)settingsSelectedAssetId='';
      await refreshMachineConfiguration();
      if($('dashboardView')&&!$('dashboardView').hidden)await syncDashboardAssetsAfterSettings(currentAsset?.id===asset.id?'':currentAsset?.id||'');
      say('Machine permanently deleted from the register.','machineSettingsModalStatus','ok');
    }catch(error){
      const message=error.message.includes('linked fault history')
        ?error.message+' Open EDIT for this machine and choose ARCHIVE MACHINE to retain its history.'
        :error.message;
      say(message,machineSettingsStatusTarget(),'error');
    }
  }
  function renderAssetModelField(value=''){
    const manualField=$('assetMakeModelManualField'),selectField=$('assetMakeModelSelectField');
    const customField=$('assetMakeModelOtherField'),select=$('assetMakeModelSelect'),manual=$('assetMakeModel');
    if(!manualField||!selectField||!customField||!select||!manual)return;
    if(machineSettings.model_dropdown_enabled===true){
      manualField.hidden=true;selectField.hidden=false;
      select.replaceChildren();
      const placeholder=document.createElement('option');placeholder.value='';placeholder.textContent='SELECT MAKE / MODEL';select.appendChild(placeholder);
      machineModels.forEach(model=>{const option=document.createElement('option');option.value=model.name;option.textContent=model.name;select.appendChild(option)});
      const other=document.createElement('option');other.value='__CUSTOM__';other.textContent='OTHER — ENTER MANUALLY';select.appendChild(other);
      if(value&&machineModels.some(model=>model.name===value)){select.value=value;customField.hidden=true;$('assetMakeModelOther').value=''}
      else if(value){select.value='__CUSTOM__';customField.hidden=false;$('assetMakeModelOther').value=value}
      else{select.value='';customField.hidden=true;$('assetMakeModelOther').value=''}
    }else{
      manualField.hidden=false;selectField.hidden=true;customField.hidden=true;
      manual.value=value||'';select.value='';
    }
  }
  function selectedAssetMakeModel(){
    if(machineSettings.model_dropdown_enabled!==true)return $('assetMakeModel').value.trim();
    const selected=$('assetMakeModelSelect').value;
    return selected==='__CUSTOM__' ? $('assetMakeModelOther').value.trim() : selected;
  }
  function handleModelDropdownDraftChange(){
    if(access?.canManageRepairMaintenancePresets!==true)return;
    modelDropdownDraft=$('modelDropdownEnabled').checked;
    updateModelDropdownSaveState();
    clearStatus('machineSettingsModalStatus');
  }
  function handleAssetSelectorDraftChange(){
    if(access?.canManageRepairMaintenancePresets!==true)return;
    assetSelectorDraft=$('assetSelectorEnabled').checked;
    updateAssetSelectorSaveState();
    clearStatus('machineSettingsModalStatus');
  }
  async function addMachineModel(event){
    event.preventDefault();if(!currentMachine||access?.canAddRepairMaintenanceMachinery!==true)return;
    const name=$('newModelName').value.trim();if(!name)return;
    const button=$('addModelSave');button.disabled=true;button.textContent='SAVING…';
    try{
      const result=await api('model-add',{machineType:currentMachine.key,name});
      await refreshMachineConfiguration();
      const persistedModel=machineModels.find(model=>model.id===result?.asset?.id&&model.name===name);
      if(!persistedModel)throw new Error('The change could not be confirmed as saved. Check the list before trying again.');
      $('newModelName').value='';
      await syncDashboardAssetsAfterSettings(result.asset.id);
      say('Registered machine saved and verified from the private GitHub repository.',machineSettingsStatusTarget(),'ok');
    }
    catch(error){say(error.message,machineSettingsStatusTarget(),'error')}
    finally{button.disabled=false;button.textContent='ADD MACHINE'}
  }
  async function removeMachineModel(model){
    if(!currentMachine||!model)return;
    if(!(await window.yardhubConfirm({title:'Archive this machine model?',body:'Archive “'+model.name+'” from '+currentMachine.label+'? Its fault history will be preserved.',confirmLabel:'ARCHIVE MODEL'})))return;
    try{
      await api('model-delete',{machineType:currentMachine.key,modelId:model.id});
      await refreshMachineConfiguration();
      if(machineModels.some(item=>item.id===model.id))throw new Error('The change could not be confirmed as saved. Check the list before trying again.');
      say('Registered machine archive verified from the private GitHub repository. Its fault history and historical records were preserved.',machineSettingsStatusTarget(),'ok');
    }
    catch(error){say(error.message,machineSettingsStatusTarget(),'error')}
  }
  function setRegisterMessage(message){
    faults=[];renderStats();const host=$('faultRows');host.replaceChildren();
    const empty=document.createElement('div');empty.className='empty';empty.textContent=message;host.appendChild(empty);
  }
  function renderAssetSelect(){
    const select=$('machineAssetSelect');if(!select)return;
    const previous=allEquipmentMode?'__ALL_EQUIPMENT__':currentAsset?.id||select.value;
    select.replaceChildren();
    const placeholder=document.createElement('option');placeholder.value='';placeholder.textContent='SELECT REGISTERED MACHINE';select.appendChild(placeholder);
    if(currentMachine?.key==='OTHER_EQUIPMENT'){
      const all=document.createElement('option');all.value='__ALL_EQUIPMENT__';all.textContent='ALL EQUIPMENT — COMBINED REGISTER';select.appendChild(all);
    }
    assets.forEach(asset=>{
      const option=document.createElement('option');option.value=asset.id;
      option.textContent=[asset.asset_code,asset.name,asset.make_model,asset.status==='ARCHIVED'?'ARCHIVED':null].filter(Boolean).join(' · ');
      select.appendChild(option);
    });
    if(unassignedCount>0){const legacy=document.createElement('option');legacy.value='__UNASSIGNED__';legacy.textContent='UNASSIGNED / LEGACY FAULTS ('+unassignedCount+')';select.appendChild(legacy)}
    updateAssetSelectorVisibility();
    select.value=[...select.options].some(option=>option.value===previous)?previous:'';
  }
  async function syncDashboardAssetsAfterSettings(preferredId=''){
    if(!currentMachine)return;
    const result=await api('asset-list',{machineType:currentMachine.key});
    assets=Array.isArray(result.assets)?result.assets:[];
    unassignedCount=Number(result.unassignedCount)||0;
    renderAssetSelect();
    const target=preferredId&&assets.some(asset=>asset.id===preferredId)?preferredId:
      (currentAsset&&assets.some(asset=>asset.id===currentAsset.id)?currentAsset.id:'');
    if(target){$('machineAssetSelect').value=target;await selectMachineAsset(target)}
    else{
      currentAsset=null;unassignedMode=false;
      const active=assets.filter(asset=>asset.status==='ACTIVE');
      if(currentMachine.key==='OTHER_EQUIPMENT'&&assets.length){$('machineAssetSelect').value='__ALL_EQUIPMENT__';await selectMachineAsset('__ALL_EQUIPMENT__')}
      else if(active.length===1){$('machineAssetSelect').value=active[0].id;await selectMachineAsset(active[0].id)}
      else setRegisterMessage(assets.length?(machineSettings.asset_selector_enabled===true?'Select an individual machine from the dropdown to view its own fault register.':'The registered-machine menu is disabled in CONFIGURATION. Enable it to choose a machine and view its fault register.'):'No machines are registered in this category yet.');
      applyPermissions();
    }
  }
  async function loadMachine(key){
    currentMachine=machine(key);currentAsset=null;unassignedMode=false;allEquipmentMode=false;assets=[];unassignedCount=0;machinePresets=[];machineSettings={model_dropdown_enabled:true,asset_selector_enabled:true,registration_enabled:true};modelDropdownDraft=true;assetSelectorDraft=true;registrationDraft=true;
    setView('dashboardView');
    const icon=$('machineIcon');if(icon)icon.src=currentMachine.icon;
    $('machineCategoryLabel').textContent=currentMachine.sub;
    $('machineTitle').textContent='SELECT A MACHINE';
    $('machineAssetControls').hidden=true;
    $('machineAssetSelect').replaceChildren(new Option('LOADING MACHINERY…',''));
    setRegisterMessage(access?.canReadRepairMaintenanceMachinery===true?'Loading registered machines…':'Your tier does not have READ access to R&M MACHINERY.');
    applyPermissions();
    if(access?.canReadRepairMaintenanceMachinery!==true){say('R&M MACHINERY READ permission is required to select an individual machine.','dashboardStatus','error');return}
    try{
      const [result,settingsResult]=await Promise.all([
        api('asset-list',{machineType:currentMachine.key}),
        api('settings-get',{machineType:currentMachine.key})
      ]);
      machineSettings=settingsResult.settings||{model_dropdown_enabled:true,asset_selector_enabled:true};
      modelDropdownDraft=machineSettings.model_dropdown_enabled===true;
      assetSelectorDraft=machineSettings.asset_selector_enabled===true;
      assets=Array.isArray(result.assets)?result.assets:[];
      unassignedCount=Number(result.unassignedCount)||0;
      renderAssetSelect();
      const active=assets.filter(asset=>asset.status==='ACTIVE');
      if(currentMachine.key==='OTHER_EQUIPMENT'&&assets.length){
        $('machineAssetSelect').value='__ALL_EQUIPMENT__';
        await selectMachineAsset('__ALL_EQUIPMENT__');
      }else if(active.length===1){
        $('machineAssetSelect').value=active[0].id;
        await selectMachineAsset(active[0].id);
      }else if(active.length>1){
        setRegisterMessage(machineSettings.asset_selector_enabled===true?'Select an individual machine from the dropdown to view its own fault register.':'The registered-machine menu is disabled in CONFIGURATION. Enable it to choose an individual machine and open its fault register.');
        say(active.length+' active machines registered in this category.'+(machineSettings.asset_selector_enabled===true?' Select one to continue.':' Menu currently disabled in RMS settings.'),'dashboardStatus','ok');
      }else if(assets.length>0){
        setRegisterMessage(machineSettings.asset_selector_enabled!==true
          ?'The registered-machine menu is disabled in CONFIGURATION. Enable it to select an archived machine and view historical faults.'
          :(unassignedCount>0?'No active machines. Archived machines remain selectable for history; unassigned legacy faults are also available.':'No active machines. Archived machines remain selectable to view their historical fault records.'));
        say('No active machines are registered in this category.','dashboardStatus','ok');
      }else if(unassignedCount>0){
        setRegisterMessage(machineSettings.asset_selector_enabled!==true?'The registered-machine menu is disabled in CONFIGURATION. Enable it to review unassigned legacy fault records.':'No machines are registered yet. Select UNASSIGNED / LEGACY FAULTS to review existing records.');
        say(unassignedCount+' existing fault record(s) are not yet assigned to a machine.','dashboardStatus','ok');
      }else{
        setRegisterMessage('No machines are registered in this category yet. Add the first machine in CONFIGURATION.');
        say('Machinery register is ready.','dashboardStatus','ok');
      }
      applyPermissions();
    }catch(error){
      assets=[];unassignedCount=0;renderAssetSelect();setRegisterMessage(error.message);say(error.message,'dashboardStatus','error');
    }
  }
  async function selectMachineAsset(value){
    if(!currentMachine||!value)return;
    allEquipmentMode=value==='__ALL_EQUIPMENT__';
    unassignedMode=value==='__UNASSIGNED__';
    currentAsset=(unassignedMode||allEquipmentMode)?null:assets.find(asset=>asset.id===value)||null;
    if(!unassignedMode&&!allEquipmentMode&&!currentAsset){say('The selected machine is no longer available. Refresh the category and try again.','dashboardStatus','error');return}
    $('machineTitle').textContent=allEquipmentMode?'ALL OTHER EQUIPMENT':unassignedMode?'UNASSIGNED / LEGACY FAULTS':currentAsset.name;
    $('machineAssetSelect').value=value;
    const canCreate=(access?.canCreateRepairMaintenance===true||access?.canEditRepairMaintenance===true)&&!unassignedMode&&!allEquipmentMode&&currentAsset?.status==='ACTIVE';
    $('openCreateFault').hidden=!canCreate;
    $('openCreateFault').disabled=!canCreate;
    setRegisterMessage('Loading fault records…');
    try{
      const args=allEquipmentMode?{machineType:currentMachine.key,allEquipment:true}:unassignedMode?{machineType:currentMachine.key,unassigned:true}:{machineType:currentMachine.key,assetId:currentAsset.id};
      const result=await api('list',args);faults=Array.isArray(result.faults)?result.faults:[];renderRows();
      try{if(!allEquipmentMode)await refreshMachinePresets();else renderPresetSelect();say(`${faults.length} fault${faults.length===1?'':'s'} loaded · ${allEquipmentMode?'All registered equipment':unassignedMode?'Legacy records':currentAsset.name} · ${new Date().toLocaleTimeString('en-GB')}`,'dashboardStatus','ok')}
      catch(error){renderPresetSelect();say(`Faults loaded, but machine presets could not be loaded: ${error.message}`,'dashboardStatus','error')}
    }catch(error){faults=[];renderRows();say(error.message,'dashboardStatus','error')}
    applyPermissions();
  }
  async function reloadCurrentRegister(){
    if(!currentMachine)return;
    const selected=allEquipmentMode?'__ALL_EQUIPMENT__':unassignedMode?'__UNASSIGNED__':currentAsset?.id;
    if(selected)return selectMachineAsset(selected);
  }
  async function openAssetEditor(asset=null){
    if((asset&&access?.canManageRepairMaintenanceMachinery!==true)||(!asset&&access?.canAddRepairMaintenanceMachinery!==true&&access?.canManageRepairMaintenanceMachinery!==true)||!currentMachine)return;
    try{
      assetEditorFromSettings=$('presetsOverlay')?.classList.contains('open')===true;
      assetEditorDashboardVisible=!$('dashboardView').hidden;
      editingAssetId=asset?.id||null;editingAssetRecord=asset||null;
      clearStatus('assetStatus');
      $('assetMachineType').textContent=currentMachine.label;
      $('assetCode').value=asset?.asset_code||'';
      $('assetCode').closest('.form-field').hidden=machineSettings.registration_enabled===false;
      renderAssetModelField(asset?.make_model||asset?.name||'');
      $('assetEditorTitle').textContent=asset?'EDIT MACHINERY':'ADD MACHINERY';
      $('assetSaveButton').textContent=asset?'SAVE CHANGES':'ADD MACHINERY';
      $('archiveAssetButton').hidden=!asset||asset.status!=='ACTIVE';
      showOverlay('assetOverlay');
    }catch(error){say(error.message,assetEditorFromSettings?'machineSettingsModalStatus':'dashboardStatus','error')}
  }
  async function saveAsset(event){
    event.preventDefault();if(!currentMachine||(editingAssetId?access?.canManageRepairMaintenanceMachinery!==true:(access?.canAddRepairMaintenanceMachinery!==true&&access?.canManageRepairMaintenanceMachinery!==true)))return;
    const button=$('assetSaveButton');button.disabled=true;button.textContent='SAVING…';
    try{
      const wasEdit=Boolean(editingAssetId),fromSettings=assetEditorFromSettings,dashboardWasVisible=assetEditorDashboardVisible;
      const makeModel=selectedAssetMakeModel();
      if(!makeModel)throw new Error('Make / Model is required.');
      const payload={machineType:currentMachine.key,name:makeModel,assetCode:machineSettings.registration_enabled===false?(editingAssetRecord?.asset_code||''):$('assetCode').value.trim(),makeModel};
      if(wasEdit&&access?.canManageRepairMaintenanceMachinery!==true)throw new Error('INPUT access allows adding machinery but not editing existing machines.');
      const result=wasEdit?await api('asset-update',{...payload,assetId:editingAssetId}):await api('asset-add',payload);
      const saved=result.asset;if(!saved)throw new Error('The R&M service did not confirm the machinery record.');
      await refreshMachineConfiguration();
      const persistedAsset=machineModels.find(item=>item.id===saved.id&&item.make_model===makeModel&&item.status==='ACTIVE');
      if(!persistedAsset)throw new Error('The change could not be confirmed as saved. Check the list before trying again.');
      closeOverlay('assetOverlay');editingAssetId=null;editingAssetRecord=null;
      if(fromSettings){
        settingsSelectedAssetId=saved.id;
        if(dashboardWasVisible)await syncDashboardAssetsAfterSettings(saved.id);
        say(wasEdit?'Machine details updated.':'Machine registered successfully.','machineSettingsModalStatus','ok');
      }else{
        await loadMachine(currentMachine.key);
        if(saved.status==='ACTIVE'){ $('machineAssetSelect').value=saved.id; await selectMachineAsset(saved.id); }
        say(wasEdit?'Machine details updated.':'Machine registered successfully.','dashboardStatus','ok');
      }
    }catch(error){say(error.message,assetEditorFromSettings?'machineSettingsModalStatus':'assetStatus','error')}
    finally{button.disabled=false;button.textContent=editingAssetId?'SAVE CHANGES':'ADD MACHINERY'}
  }
  async function archiveCurrentAsset(){
    const asset=editingAssetRecord;
    if(!currentMachine||!asset||access?.canManageRepairMaintenanceMachinery!==true)return;
    if(!(await window.yardhubConfirm({title:'Archive this machine?',body:'Archive “'+asset.name+'”? Its fault history and evidence will be kept, but new faults cannot be added.',confirmLabel:'ARCHIVE MACHINE'})))return;
    const button=$('archiveAssetButton');button.disabled=true;button.textContent='ARCHIVING…';
    try{
      await api('asset-archive',{machineType:currentMachine.key,assetId:asset.id});
      const fromSettings=assetEditorFromSettings,dashboardWasVisible=assetEditorDashboardVisible;
      await refreshMachineConfiguration();
      if(machineModels.some(item=>item.id===asset.id))throw new Error('The change could not be confirmed as saved. Check the list before trying again.');
      closeOverlay('assetOverlay');editingAssetId=null;editingAssetRecord=null;
      if(fromSettings){
        settingsSelectedAssetId='';
        if(dashboardWasVisible)await syncDashboardAssetsAfterSettings(currentAsset?.id||'');
        say('Machine archived. Its fault history remains available.','machineSettingsModalStatus','ok');
      }else{
        say('Machine archived. Its fault history remains available.','dashboardStatus','ok');
        await loadMachine(currentMachine.key);
      }
    }catch(error){say(error.message,assetEditorFromSettings?'machineSettingsModalStatus':'assetStatus','error')}
    finally{button.disabled=false;button.textContent='ARCHIVE MACHINE'}
  }
  async function readFile(file){return new Promise((resolve,reject)=>{const reader=new FileReader();reader.onerror=()=>reject(new Error('Unable to read selected file.'));reader.onload=()=>resolve(String(reader.result||''));reader.readAsDataURL(file)})}
  async function uploadFile(faultId,file,kind){
    if(!file)return;
    if(file.size>4*1024*1024)throw new Error('File exceeds the 4 MB limit.');
    const dataUrl=await readFile(file);
    return api('upload',{faultId,filename:file.name,mimeType:file.type,kind,dataUrl});
  }
  async function createFault(event){
    event.preventDefault();if(busy||!currentMachine||!currentAsset||unassignedMode||currentAsset.status!=='ACTIVE')return;
    const preset=selectedPreset(),description=$('newFaultDescription').value.trim(),otherArea=$('newFaultOther').value.trim();
    if(!preset){say('Select an area / part of machinery.','createFaultStatus','error');return}
    if(preset.is_other&&!otherArea){say('Enter the machinery area or part.','createFaultStatus','error');$('newFaultOther').focus();return}
    if(!description)return;
    const button=$('createFaultSave');button.disabled=true;button.textContent='SAVING…';
    try{
      const result=await api('create',{machineType:currentMachine.key,assetId:currentAsset.id,presetId:preset.id,otherArea,description,priority:$('newFaultPriority').value});
      const photo=$('newFaultPhoto').files?.[0];
      let photoError='';if(photo){try{await uploadFile(result.fault.id,photo,'PHOTO')}catch(error){photoError=`Fault saved, but the photo did not upload: ${error.message}`}}
      $('createForm').reset();renderPresetSelect();closeOverlay('createOverlay');await reloadCurrentRegister();say(photoError||'Fault / defect created successfully.','dashboardStatus',photoError?'error':'ok');if(photoError&&window.yardhubAlert)window.yardhubAlert(photoError);
    }catch(error){say(error.message,'createFaultStatus','error')}
    finally{button.disabled=false;button.textContent='CREATE FAULT'}
  }
  function renderPresetManager(){
    const host=$('presetItems');if(!host)return;host.replaceChildren();
    if(!machinePresets.length){const empty=document.createElement('p');empty.className='empty';empty.textContent='No presets configured for this machine.';host.appendChild(empty);return}
    machinePresets.forEach(preset=>{
      const row=document.createElement('div');row.className='preset-row';
      const name=document.createElement('strong');name.textContent=preset.name;row.appendChild(name);
      if(preset.is_other){const fixed=document.createElement('small');fixed.textContent='DEFAULT · REQUIRED';row.appendChild(fixed)}
      else{const remove=document.createElement('button');remove.type='button';remove.className='btn danger compact';remove.textContent='REMOVE';remove.addEventListener('click',()=>removeMachinePreset(preset));row.appendChild(remove)}
      host.appendChild(row);
    });
  }
  async function openPresetManager(){
    if(!currentMachine||access?.canManageRepairMaintenancePresets!==true)return;
    try{
      await Promise.all([refreshMachinePresets(),refreshMachineConfiguration()]);
      $('presetMachineTitle').textContent=currentMachine.label;showOverlay('presetsOverlay');
    }catch(error){say(error.message,'dashboardStatus','error')}
  }
  async function addMachinePreset(event){
    event.preventDefault();if(busy||!currentMachine)return;
    const name=$('newPresetName').value.trim();if(!name)return;
    const button=$('addPresetSave');button.disabled=true;button.textContent='SAVING…';
    try{
      const saved=await api('preset-add',{machineType:currentMachine.key,name});
      await refreshMachinePresets();
      if(!saved?.preset?.id||!machinePresets.some(preset=>preset.id===saved.preset.id&&preset.name===name)){
        throw new Error('The change could not be confirmed as saved. Check the list before trying again.');
      }
      $('newPresetName').value='';say('Machine preset saved and verified from the private GitHub repository.',machineSettingsStatusTarget(),'ok');
    }
    catch(error){say(error.message,machineSettingsStatusTarget(),'error')}
    finally{button.disabled=false;button.textContent='ADD PRESET'}
  }
  async function removeMachinePreset(preset){
    if(!currentMachine||!preset||preset.is_other)return;
    if(!(await window.yardhubConfirm({title:'Remove this preset?',body:'Remove “'+preset.name+'” from '+currentMachine.label+'? Existing fault records will be kept.',confirmLabel:'REMOVE PRESET',danger:true})))return;
    try{
      await api('preset-delete',{machineType:currentMachine.key,presetId:preset.id});
      await refreshMachinePresets();
      if(machinePresets.some(item=>item.id===preset.id)){
        throw new Error('The change could not be confirmed as saved. Check the list before trying again.');
      }
      say('Machine preset removal verified from the private GitHub repository. Existing fault records were not changed.',machineSettingsStatusTarget(),'ok');
    }
    catch(error){say(error.message,machineSettingsStatusTarget(),'error')}
  }
  async function openDetails(id,number){
    try{
      const result=await api('get',{faultId:id});currentFault=result.fault;currentFault.displayNumber=number;
      $('detailNumber').textContent=String(number).padStart(2,'0');$('detailName').textContent=currentFault.fault_name;$('detailMachine').textContent=currentAsset?(currentAsset.asset_code?currentAsset.asset_code+' · ':'')+currentAsset.name:(unassignedMode?'UNASSIGNED / LEGACY FAULTS':machine(currentFault.machine_type).label);
      $('detailDescription').textContent=currentFault.description;const statusSelect=$('detailStatus');statusSelect.querySelectorAll('option[data-legacy="true"]').forEach(option=>option.remove());if(![...statusSelect.options].some(option=>option.value===currentFault.status)){const legacyStatus=document.createElement('option');legacyStatus.value=currentFault.status;legacyStatus.textContent=currentFault.status;legacyStatus.dataset.legacy='true';statusSelect.appendChild(legacyStatus)}statusSelect.value=currentFault.status;$('detailPriority').value=currentFault.priority;clearStatus('detailUpdateStatus');
      renderDetailPriority();renderEvidence(result.attachments||[]);renderNotes(result.notes||[]);
      const editable=access.canEditRepairMaintenance===true;
      ['detailStatus','detailPriority','updateFault','toggleNoteComposer','detailAddNote','attachFile','addPhoto'].forEach(id=>{const e=$(id);if(e)e.disabled=!editable});
      $('solveFaultButton').hidden=access.canEditRepairMaintenance!==true;$('deleteFaultButton').hidden=access.canDeleteRepairMaintenance!==true;
      showOverlay('detailsOverlay');
    }catch(error){say(error.message,'dashboardStatus','error')}
  }
  function renderDetailPriority(){const v=$('detailPriority').value;$('detailPriorityText').textContent=v;$('detailPriorityTag').style.borderColor=v==='HIGH'?'#ff2028':v==='MEDIUM'?'#ffd21a':'#aab5c0';}
  function renderEvidence(items){
    const photos=items.filter(x=>x.kind==='PHOTO'),files=items.filter(x=>x.kind!=='PHOTO');$('photoCount').textContent=photos.length;$('fileCount').textContent=files.length;
    $('photoItems').innerHTML=photos.map(x=>`<a href="${safe(x.signedUrl)}" target="_blank" rel="noopener"><img class="photo-thumb" src="${safe(x.signedUrl)}" alt="${safe(x.filename)}"></a>`).join('');
    $('fileItems').innerHTML=files.map(x=>`<a class="file-chip" href="${safe(x.signedUrl)}" target="_blank" rel="noopener">📎 ${safe(x.filename)}</a>`).join('');
  }
  function renderNotes(notes){$('notesList').innerHTML=notes.length?notes.map(n=>`<div class="note-item">${safe(n.note)}<small>${safe(n.created_by)} · ${safe(new Date(n.created_at).toLocaleString('en-GB'))}</small></div>`).join(''):'<div class="empty" style="padding:12px">No notes recorded.</div>'}
  async function refreshDetails(){if(!currentFault)return;const result=await api('get',{faultId:currentFault.id});currentFault=result.fault;renderEvidence(result.attachments||[]);renderNotes(result.notes||[]);}
  async function updateFault(){if(!currentFault||busy)return;const button=$('updateFault'),status=$('detailStatus').value,priority=$('detailPriority').value;button.disabled=true;button.textContent='SAVING…';clearStatus('detailUpdateStatus');say('Saving fault updates…','detailUpdateStatus');try{const result=await api('update',{faultId:currentFault.id,status,priority});if(!result.fault)throw new Error('The R&M service did not confirm that the fault was updated.');if(result.fault.status!==status)throw new Error('The R&M service did not save the new status. The fault is still '+result.fault.status+'.');currentFault=result.fault;closeOverlay('detailsOverlay');await reloadCurrentRegister();say('Fault / defect updated.','dashboardStatus','ok')}catch(error){say(error.message,'detailUpdateStatus','error');say(error.message,'dashboardStatus','error')}finally{button.disabled=false;button.textContent='✓ UPDATE';renderDetailPriority()}}
  function startNote(){if(!currentFault)return;$('noteComposer').classList.add('open');$('noteText').focus()}
  async function saveNote(){const note=$('noteText').value.trim();if(!currentFault)return;if(!note){say('Write a note first.','detailUpdateStatus','error');$('noteText').focus();return}const button=$('saveNote');button.disabled=true;try{await api('note-add',{faultId:currentFault.id,note});$('noteText').value='';$('noteComposer').classList.remove('open');await refreshDetails()}catch(error){say(error.message,'detailUpdateStatus','error')}finally{button.disabled=false}}
  async function doUpload(file,kind){if(!currentFault||!file)return;const button=kind==='PHOTO'?$('addPhoto'):$('attachFile');button.disabled=true;try{await uploadFile(currentFault.id,file,kind);await refreshDetails();say(`${kind==='PHOTO'?'Photo':'File'} attached successfully.`,'detailUpdateStatus','ok')}catch(error){say(error.message,'detailUpdateStatus','error')}finally{button.disabled=false;$('photoInput').value='';$('fileInput').value=''}}
  async function solveFault(){if(!currentFault||busy)return;const button=$('solveFaultButton');button.disabled=true;try{$('detailStatus').value='SOLVED';await updateFault();if(currentFault&&currentFault.status==='SOLVED'){if(faults.some(fault=>fault.id===currentFault.id))say('Fault marked SOLVED. It remains in the fault register.','dashboardStatus','ok');else say('Fault was marked SOLVED but is no longer in the fault register. It may have been deleted — contact an administrator before re-creating it.','dashboardStatus','error')}}finally{button.disabled=false}}
  async function deleteFault(){if(!currentFault||busy)return;if(access?.canDeleteRepairMaintenance!==true){say('Only accounts with R&M delete access can delete a fault.','detailUpdateStatus','error');return}const label=currentFault.fault_name||'this fault';if(!(await window.yardhubConfirm({title:'Permanently delete this fault?',body:'Permanently delete “'+label+'”? This cannot be undone.',confirmLabel:'DELETE THIS FAULT',danger:true})))return;const button=$('deleteFaultButton');button.disabled=true;try{await api('delete',{faultId:currentFault.id});closeOverlay('detailsOverlay');await reloadCurrentRegister();say('Fault deleted.','dashboardStatus','ok')}catch(error){say(error.message,'detailUpdateStatus','error');say(error.message,'dashboardStatus','error')}finally{button.disabled=false}}
  async function populateAssetFilter(typeId,assetId,includeUnassigned=false){
    const typeSelect=$(typeId),assetSelect=$(assetId);if(!typeSelect||!assetSelect)return;
    const machineType=typeSelect.value||'';
    const previous=assetSelect.value;assetSelect.replaceChildren();
    const all=document.createElement('option');all.value='';all.textContent='ALL MACHINES IN CATEGORY';assetSelect.appendChild(all);
    if(!machineType){assetSelect.disabled=true;return}
    assetSelect.disabled=false;
    try{
      const result=await api('asset-list',{machineType});
      (result.assets||[]).forEach(asset=>{
        const option=document.createElement('option');option.value=asset.id;
        option.textContent=[asset.asset_code,asset.name,asset.status==='ARCHIVED'?'ARCHIVED':null].filter(Boolean).join(' · ');
        assetSelect.appendChild(option);
      });
      if(includeUnassigned&&Number(result.unassignedCount)>0){const option=document.createElement('option');option.value='__UNASSIGNED__';option.textContent='UNASSIGNED / LEGACY FAULTS';assetSelect.appendChild(option)}
      if([...assetSelect.options].some(option=>option.value===previous))assetSelect.value=previous;
    }catch(error){say(error.message,'dashboardStatus','error')}
  }
  function openReportGenerator(){
    if(access?.canExportRepairMaintenanceReports!==true){say('R&M PDF reports require export permission.','dashboardStatus','error');return}
    $('reportMachineType').value=currentMachine?.key||'';
    $('reportAssetId').value='';
    showOverlay('reportOverlay');
    if(currentMachine){
      populateAssetFilter('reportMachineType','reportAssetId',true).then(()=>{
        $('reportAssetId').value=unassignedMode?'__UNASSIGNED__':(currentAsset?.id||'');
      });
    }else populateAssetFilter('reportMachineType','reportAssetId',true);
  }
  function reportDate(value){const d=new Date(value);return Number.isNaN(d.getTime())?'—':d.toLocaleString('en-GB')}
  function reportFileSize(value){const n=Number(value)||0;return n>=1048576?(n/1048576).toFixed(1)+' MB':Math.max(1,Math.ceil(n/1024))+' KB'}
  function renderPdfExports(reports){const host=$('pdfExportList');reports.forEach(report=>{const row=document.createElement('article');row.className='pdf-export-row';const main=document.createElement('div');main.className='pdf-export-main';const name=document.createElement('strong');name.className='pdf-export-name';name.textContent=report.file_name||'R&M PDF REPORT';main.appendChild(name);const meta=document.createElement('span');meta.className='pdf-export-meta';meta.textContent=(report.asset_name|| (report.machine_type?machine(report.machine_type).label:'ALL MACHINERY'))+' · '+(Number(report.record_count)||0)+' record(s) · '+reportDate(report.created_at)+' · '+reportFileSize(report.file_size_bytes);main.appendChild(meta);const actions=document.createElement('div');actions.className='pdf-export-actions';[['display','DISPLAY','btn'],['print','PRINT','btn'],['download','DOWNLOAD','btn'],['delete','DELETE','btn delete-export']].forEach(([action,label,cls])=>{if(action==='delete'&&access?.canDeleteRepairMaintenance!==true)return;const b=document.createElement('button');b.type='button';b.className=cls;b.textContent=label;if(action==='download')b.dataset.pdfDownloadFor=report.id;b.addEventListener('click',()=>action==='delete'?deletePdfExport(report):action==='download'?downloadPdfExport(report,b):openPdfExport(report,action));actions.appendChild(b)});row.append(main,actions);host.appendChild(row)})}
  async function loadPdfExports(reset=true){if(exportsLoading)return;exportsLoading=true;const host=$('pdfExportList'),more=$('loadMoreExports');if(reset){exportOffset=0;host.replaceChildren();const loading=document.createElement('div');loading.className='empty';loading.textContent='Loading PDF exports…';host.appendChild(loading);more.hidden=true}try{const result=await api('export-list',{machineType:$('pdfExportsMachineType').value||'',assetId:$('pdfExportsAssetId').value||'',offset:exportOffset});const reports=Array.isArray(result.reports)?result.reports:[];if(reset)host.replaceChildren();renderPdfExports(reports);exportOffset+=reports.length;more.hidden=result.hasMore!==true;if(reset&&!reports.length){const empty=document.createElement('div');empty.className='empty';empty.textContent='No PDF exports found for this machinery filter.';host.appendChild(empty)}}catch(error){if(reset){host.replaceChildren();const e=document.createElement('div');e.className='empty';e.textContent=error.message;host.appendChild(e)}say(error.message,'dashboardStatus','error')}finally{exportsLoading=false}}
  function openReports(){if(access?.canExportRepairMaintenanceReports!==true){say('R&M PDF reports require export permission.','dashboardStatus','error');return}$('pdfExportsMachineType').value='';$('pdfExportsAssetId').value='';showOverlay('exportsOverlay');populateAssetFilter('pdfExportsMachineType','pdfExportsAssetId').then(()=>loadPdfExports(true))}
  /* R&M row DOWNLOAD is two taps, because the bytes are not in hand when
   * the row is tapped: any fetch before the share loses the user gesture
   * on iOS, so the share must wait for a second tap. The first tap fetches
   * the PDF bytes (export-url) and caches them; the button says READY and
   * a plain message (modal, above the overlay) says to tap DOWNLOAD again.
   * The second tap shares the cached bytes synchronously, inside the
   * gesture. The list is paginated at 50 rows, so fetching every row up
   * front would download up to 50 PDFs the user never opens — the two-tap
   * fetch only ever downloads the report the user tapped. */
  function pdfExportFileName(report){return report.file_name||'R&M PDF REPORT.pdf'}
  function pdfExportDownloadButton(reportId){return [...document.querySelectorAll('[data-pdf-download-for]')].find(b=>b.dataset.pdfDownloadFor===String(reportId))||null}
  function fetchPdfExportBytes(report,button){
    if(typeof window.yardhubDataUrlToPdfBlob!=='function')return Promise.reject(new Error('The PDF download helper has not loaded. Refresh and try again.'));
    if(button){button.disabled=true;button.textContent='PREPARING\u2026'}
    return api('export-url',{reportId:report.id}).then(r=>{
      if(!r.signedUrl)throw new Error('The PDF download link could not be created. Try again.');
      pdfExportBlobs[report.id]=window.yardhubDataUrlToPdfBlob(r.signedUrl);
      return r.fileName||report.file_name||'R&M PDF REPORT.pdf';
    }).then(name=>{
      if(button){button.disabled=false;button.textContent='READY \u2014 TAP AGAIN'}
      return name;
    }).catch(error=>{
      if(button){button.disabled=false;button.textContent='DOWNLOAD'}
      throw error;
    });
  }
  function shareCachedPdfExport(report){
    if(typeof window.yardhubDownloadPdf!=='function'){window.yardhubAlert('The PDF download helper has not loaded. Refresh and try again.');return}
    window.yardhubDownloadPdf(pdfExportBlobs[report.id],pdfExportFileName(report),message=>window.yardhubAlert(message));
  }
  function downloadPdfExport(report,button){
    if(!report?.id){window.yardhubAlert('This PDF export cannot be downloaded. Refresh and try again.');return}
    if(pdfExportBlobs[report.id]){shareCachedPdfExport(report);return}
    fetchPdfExportBytes(report,button||pdfExportDownloadButton(report.id)).then(()=>{
      window.yardhubAlert('PDF ready. Tap DOWNLOAD again to save it.');
    }).catch(error=>{
      window.yardhubAlert(error.message||'The PDF could not be downloaded. Check your connection and try again.');
    });
  }
  /* After GENERATE the tap gesture is long gone (export-create + list
   * reload), so the new report cannot be shared straight away. Instead the
   * new report's bytes are fetched once — the user has just asked for this
   * report — its row is marked READY, and a plain message (modal, above
   * the overlay) tells the user to tap DOWNLOAD on the new report. */
  function prepareNewPdfExportDownload(report){
    const button=pdfExportDownloadButton(report.id);
    fetchPdfExportBytes(report,button).then(()=>{
      if(button)button.textContent='READY \u2014 TAP TO SAVE';
      window.yardhubAlert('PDF report saved to PDF EXPORTS \u00b7 '+(report.file_name||'Report created')+'. Tap DOWNLOAD on the new report to save it.');
    }).catch(()=>{
      window.yardhubAlert('PDF report saved to PDF EXPORTS \u00b7 '+(report.file_name||'Report created')+'. The download could not be prepared \u2014 tap DOWNLOAD on the new report to try again.');
    });
  }
  async function openPdfExport(report,mode){const frame=$('pdfPreviewFrame');if(!frame){await window.yardhubAlert('The PDF preview is unavailable. Refresh and try again.');return}previewReport=report;previewDataUrl=null;$('pdfPreviewTitle').textContent=report.file_name||'PDF EXPORT';frame.src='about:blank';showOverlay('pdfPreviewOverlay');try{const r=await api('export-url',{reportId:report.id});previewDataUrl=r.signedUrl;frame.src=r.signedUrl;if(mode==='print')frame.addEventListener('load',async()=>{try{frame.contentWindow.print()}catch{await window.yardhubAlert('Printing did not work from this preview. Tap DOWNLOAD to save the PDF instead.')}},{once:true})}catch(error){closeOverlay('pdfPreviewOverlay');await window.yardhubAlert(error.message||'The PDF preview could not be opened. Try again.')}}
  async function deletePdfExport(report){if(access?.canDeleteRepairMaintenance!==true){say('Only R&M MANAGE accounts can delete PDF exports.','dashboardStatus','error');return}if(!(await window.yardhubConfirm({title:'Delete this PDF export?',body:'Delete “'+report.file_name+'” from PDF EXPORTS? This cannot be undone.',confirmLabel:'DELETE PDF',danger:true})))return;try{await api('export-delete',{reportId:report.id});say('PDF export deleted.','dashboardStatus','ok');await loadPdfExports(true)}catch(error){say(error.message,'dashboardStatus','error')}}
  async function generatePdfReport(){if(access?.canExportRepairMaintenanceReports!==true){say('R&M PDF reports require export permission.','dashboardStatus','error');return}const b=$('generatePdfReport'),machineType=$('reportMachineType').value||'',assetChoice=$('reportAssetId').value||'';const filters=machineType?{machineType}:{};if(assetChoice==='__UNASSIGNED__')filters.unassigned=true;else if(assetChoice)filters.assetId=assetChoice;b.disabled=true;b.textContent='CREATING PDF…';try{const r=await api('export-create',filters,90000);closeOverlay('reportOverlay');$('pdfExportsMachineType').value=machineType;$('pdfExportsAssetId').value=assetChoice&&!assetChoice.startsWith('__')?assetChoice:'';showOverlay('exportsOverlay');await populateAssetFilter('pdfExportsMachineType','pdfExportsAssetId').then(()=>{$('pdfExportsAssetId').value=$('reportAssetId').value==='__UNASSIGNED__'?'':$('reportAssetId').value});await loadPdfExports(true);if(r.report?.id)prepareNewPdfExportDownload(r.report);else await window.yardhubAlert('PDF report saved to PDF EXPORTS \u00b7 '+(r.report?.file_name||'Report created'))}catch(error){await window.yardhubAlert(error.message)}finally{b.disabled=false;b.textContent='GENERATE PDF REPORT'}}
  function applyPermissions(){
    const edit=access.canEditRepairMaintenance===true,del=access.canDeleteRepairMaintenance===true,exp=access.canExportRepairMaintenanceReports===true;
    ['updateFault','toggleNoteComposer','detailAddNote','attachFile','addPhoto'].forEach(id=>{const e=$(id);if(e)e.disabled=!edit});
    const canCreate=(access.canCreateRepairMaintenance===true||edit)&&!unassignedMode&&currentAsset?.status==='ACTIVE';
    $('openCreateFault').hidden=!canCreate;$('openCreateFault').disabled=!canCreate;
    $('solveFaultButton').hidden=!edit;$('deleteFaultButton').hidden=!del;$('openReports').hidden=!exp;$('exportReportButton').hidden=!exp;$('pdfExportsButton').hidden=!exp;
    $('openRmsSettingsShortcut').hidden=!canOpenMachineryConfiguration();
    $('openSettingsWorkspace').hidden=!canOpenMachineryConfiguration();
    renderSettingsAssetManager();
  }
  let startRepairMaintenanceAutoRefresh=()=>{},rmRefreshRunning=false;
  const settleWithin=(promise,ms)=>Promise.race([Promise.resolve(promise).catch(()=>{}),new Promise(resolve=>setTimeout(resolve,ms))]);
  async function revealWhenReady(){
    if(!document.getElementById('selectorView')?.hidden){
      await settleWithin(window.YARDHUB_RM_STRUCTURE_READY,4000);
      const icons=[...document.querySelectorAll('#machineGrid img')].filter(img=>!img.complete);
      await settleWithin(Promise.all(icons.map(img=>img.decode?img.decode().catch(()=>{}):new Promise(resolve=>{img.addEventListener('load',resolve,{once:true});img.addEventListener('error',resolve,{once:true})}))),3000);
    }
    await (window.YARDHUB_BOOT_PAINTED?window.YARDHUB_BOOT_PAINTED():Promise.resolve());
    window.YARDHUB_BOOT_REVEAL?.('repair-maintenance');
  }
  async function init(){
    const session=window.DowntimeCentral?.session;
    if(!session?.token){$('loadingView').hidden=true;document.querySelector('.frame').hidden=true;$('accessDenied').classList.add('show');$('accessDeniedMessage').textContent='No active WS PILOT session. Open R&M from WS PILOT after signing in.';return}
    try{
      const result=await api('access');access=result.permissions||{};
      if(!access.canAccessYardHub||!access.canAccessRepairMaintenance)throw new Error('This account does not have access to WS PILOT · R&M. Contact an administrator.');
      $('sessionUser').textContent=String(result.user?.displayName||result.user?.username||'AUTHENTICATED USER').toUpperCase();
      applyPermissions();$('loadingView').hidden=true;renderSelector();
      startRepairMaintenanceAutoRefresh();
    }catch(error){$('loadingView').hidden=true;document.querySelector('.frame').hidden=true;$('accessDenied').classList.add('show');$('accessDeniedMessage').textContent=error.message;}
  }
  document.addEventListener('DOMContentLoaded',()=>{
    $('retrySession')?.addEventListener('click',()=>{document.querySelector('.frame').hidden=false;$('accessDenied').classList.remove('show');$('loadingView').hidden=false;init()});
    document.querySelectorAll('#machineGrid .machine-card[data-machine]').forEach(button=>button.addEventListener('click',()=>loadMachine(button.dataset.machine)));
    $('openRmsSettingsShortcut')?.addEventListener('click',()=>{if(canOpenMachineryConfiguration()){if(currentMachine)openMachineSettings(currentMachine.key);else renderSettingsSelector()}});
    $('openSettingsWorkspace')?.addEventListener('click',renderSettingsSelector);
    $('backToMachineryFromSettings')?.addEventListener('click',renderSelector);
    $('backFromCustomCategory')?.addEventListener('click',renderSelector);
    window.addEventListener('yard-hub:application-structure',event=>applyMachineCategoryConfig(event.detail?.repairMaintenanceCategories?.categories));
    // Automatic refresh (GitHub branch check every 0.5 s while visible) once R&M has opened.
    // Silent: same reload as the refresh icon, without the busy state; skipped while a form is open.
    startRepairMaintenanceAutoRefresh=()=>{
      const store=window.YARDHUB_GITHUB_STORE;
      if(!window.YardHubAutoRefresh||!store||window.YARDHUB_GITHUB_OFFLINE===true||window.YardHubAutoRefresh.running)return;
      window.YardHubAutoRefresh.start({store,canApply:()=>!rmRefreshRunning&&!document.querySelector('.frame')?.hidden,apply:async()=>{rmRefreshRunning=true;try{await refreshRepairMaintenanceFromGitHub({silent:true});return true}finally{rmRefreshRunning=false}}});
    };
    async function refreshRepairMaintenanceFromGitHub(options={}){
      if(document.querySelector('.frame')?.hidden)return;
      try{
        if(window.YARDHUB_GITHUB_REFRESH)await window.YARDHUB_GITHUB_REFRESH();
        if(!currentMachine){await init();return}
        const selectedAssetId=allEquipmentMode?'__ALL_EQUIPMENT__':unassignedMode?'__UNASSIGNED__':currentAsset?.id||null;
        await Promise.all([refreshMachineConfiguration(),refreshMachinePresets()]);
        if(selectedAssetId)await selectMachineAsset(selectedAssetId);
        if(currentFault)await refreshDetails();
      }catch(error){if(options.silent)throw error;say(error.message||'R&M manual refresh failed.','dashboardStatus','error')}
    }
    window.addEventListener('yardhub:manual-refresh',event=>{const work=refreshRepairMaintenanceFromGitHub();event.detail?.waitUntil?.(work)});
    // R&M runs on its own page, so its refresh icon reloads this page's R&M records from GitHub;
    // the other modules reload from GitHub when WS PILOT is opened again.
    $('rmRefreshBtn')?.addEventListener('click',async event=>{
      const button=event.currentTarget;if(button.disabled)return;
      button.disabled=true;button.setAttribute('aria-busy','true');button.title='Refreshing WS PILOT data…';rmRefreshRunning=true;
      try{
        const pending=[];
        window.dispatchEvent(new CustomEvent('yardhub:manual-refresh',{detail:{refreshedAt:new Date().toISOString(),waitUntil:work=>{pending.push(Promise.resolve(work).catch(()=>{}))}}}));
        await Promise.all(pending);
      }finally{rmRefreshRunning=false;button.disabled=false;button.setAttribute('aria-busy','false');button.title='Refresh WS PILOT data'}
    });
    document.querySelectorAll('#settingsMachineGrid .machine-card[data-settings-machine]').forEach(button=>button.addEventListener('click',()=>openMachineSettings(button.dataset.settingsMachine)));
    $('machineAssetSelect')?.addEventListener('change',event=>selectMachineAsset(event.target.value));
    document.querySelectorAll('[data-rms-tab]').forEach(button=>button.addEventListener('click',()=>setRmsSettingsTab(button.dataset.rmsTab)));
    $('settingsAddMachineryButton')?.addEventListener('click',()=>openAssetEditor());
    $('assetForm')?.addEventListener('submit',saveAsset);
    $('assetMakeModelSelect')?.addEventListener('change',()=>{$('assetMakeModelOtherField').hidden=$('assetMakeModelSelect').value!=='__CUSTOM__';if(!$('assetMakeModelOtherField').hidden)$('assetMakeModelOther').focus()});
    $('archiveAssetButton')?.addEventListener('click',archiveCurrentAsset);
    $('modelDropdownEnabled')?.addEventListener('change',handleModelDropdownDraftChange);
    $('registrationEnabled')?.addEventListener('change',handleRegistrationDraftChange);
    $('saveRegistrationSettings')?.addEventListener('click',saveRegistrationSetting);
    
    $('saveModelDropdownSettings')?.addEventListener('click',saveModelDropdownSetting);
    $('assetSelectorEnabled')?.addEventListener('change',handleAssetSelectorDraftChange);
    $('saveAssetSelectorSettings')?.addEventListener('click',saveAssetSelectorSetting);
    $('sortSelect').addEventListener('change',renderRows);
    $('backToMachinery').addEventListener('click',renderSelector);$('backToHub').addEventListener('click',event=>{if(typeof window.YARDHUB_RM_RETURN_TO_HUB==='function'){event.preventDefault();window.YARDHUB_RM_RETURN_TO_HUB();return}window.location.assign('index.html')});
    $('openCreateFault').addEventListener('click',()=>{if(currentMachine&&currentAsset&&currentAsset.status==='ACTIVE'&&!unassignedMode){renderPresetSelect();showOverlay('createOverlay')}});$('createForm').addEventListener('submit',createFault);
    $('newFaultName').addEventListener('change',setOtherAreaVisibility);$('presetAddForm').addEventListener('submit',addMachinePreset);
    $('updateFault').addEventListener('click',updateFault);$('detailPriority').addEventListener('change',renderDetailPriority);
    $('toggleNoteComposer').addEventListener('click',startNote);$('detailAddNote')?.addEventListener('click',startNote);$('saveNote').addEventListener('click',saveNote);$('cancelNote').addEventListener('click',()=>$('noteComposer').classList.remove('open'));
    $('addPhoto').addEventListener('click',()=>$('photoInput').click());$('photoInput').addEventListener('change',e=>doUpload(e.target.files?.[0],'PHOTO'));
    $('attachFile')?.addEventListener('click',()=>$('fileInput').click());$('fileInput').addEventListener('change',e=>doUpload(e.target.files?.[0],'FILE'));
    $('solveFaultButton').addEventListener('click',solveFault);$('deleteFaultButton').addEventListener('click',deleteFault);
    $('pdfPreviewPrint')?.addEventListener('click',async()=>{const f=$('pdfPreviewFrame');if(f&&f.contentWindow)try{f.contentWindow.print()}catch{await window.yardhubAlert('Printing did not work from this preview. Tap DOWNLOAD to save the PDF instead.')}});
    /* Preview DOWNLOAD: the PDF data URL is already loaded in the preview
     * frame, so the bytes are decoded synchronously (no await) and shared
     * synchronously inside this tap — the share sheet opens on the first
     * tap. No fetch, no gesture loss. */
    $('pdfPreviewDownload')?.addEventListener('click',()=>{
      if(!previewReport){window.yardhubAlert('This PDF export cannot be downloaded. Refresh and try again.');return}
      if(!previewDataUrl){window.yardhubAlert('The PDF preview has not finished loading. Tap DOWNLOAD again in a moment.');return}
      if(typeof window.yardhubDataUrlToPdfBlob!=='function'||typeof window.yardhubDownloadPdf!=='function'){window.yardhubAlert('The PDF download helper has not loaded. Refresh and try again.');return}
      let blob;
      try{blob=window.yardhubDataUrlToPdfBlob(previewDataUrl)}catch(error){window.yardhubAlert(error.message||'The PDF could not be downloaded. Check your connection and try again.');return}
      window.yardhubDownloadPdf(blob,pdfExportFileName(previewReport),message=>window.yardhubAlert(message));
    });
    $('openReports').addEventListener('click',openReports);$('pdfExportsButton').addEventListener('click',openReports);$('exportReportButton').addEventListener('click',openReportGenerator);$('generatePdfReport').addEventListener('click',generatePdfReport);$('pdfExportsMachineType').addEventListener('change',()=>populateAssetFilter('pdfExportsMachineType','pdfExportsAssetId').then(()=>loadPdfExports(true)));$('pdfExportsAssetId').addEventListener('change',()=>loadPdfExports(true));$('reportMachineType').addEventListener('change',()=>populateAssetFilter('reportMachineType','reportAssetId',true));$('loadMoreExports').addEventListener('click',()=>loadPdfExports(false));
    document.querySelectorAll('[data-close]').forEach(button=>button.addEventListener('click',()=>closeOverlay(button.dataset.close)));
    document.querySelectorAll('.overlay').forEach(overlay=>overlay.addEventListener('click',e=>{if(e.target===overlay)closeOverlay(overlay.id)}));
    // YARDHUB: wait for the private GitHub data connection before the first service call.
    // The WS PILOT splash (yardhub-boot-gate.js) stays up until R&M is ready to show: the session
    // is verified, the machine tiles carry their published labels and their icons are decoded.
    // A missing session or access shows R&M's own sign-in message instead, after the splash.
    (window.YARDHUB_WHEN_CONNECTED?window.YARDHUB_WHEN_CONNECTED():Promise.resolve()).then(()=>init()).then(revealWhenReady,revealWhenReady);
    // Inside WS PILOT (repair-maintenance-embed.js) R&M stays loaded between opens: each open starts
    // at the machinery screen with the access check and data read again, as a fresh R&M page did,
    // and the automatic GitHub check pauses while R&M is not on screen.
    if(window.__YARDHUB_RM_EMBEDDED__===true)window.YARDHUB_RM_EMBED=Object.freeze({
      shown(){currentMachine=null;currentAsset=null;currentFault=null;allEquipmentMode=false;document.querySelectorAll('.overlay.open').forEach(overlay=>closeOverlay(overlay.id));document.querySelector('.frame').hidden=false;$('accessDenied').classList.remove('show');$('loadingView').hidden=false;window.scrollTo(0,0);return init()},
      hidden(){window.YardHubAutoRefresh?.stop()}
    });
  });
})();

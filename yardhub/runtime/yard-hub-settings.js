(()=>{
  'use strict';

/* BATCH 2 (H2/H5/H4): shared in-app confirm / alert / prompt + plain-language
   wording map + back-gesture registry. First definition on a page wins. */
if(!window.yardhubConfirm){
window.YARDHUB_WORDING={
 'MODULE_DISABLED':'This part of the app is switched off for this company. Ask your administrator to switch it back on.',
 'MODULE_NOT_LOADED':'That part of the app has not loaded yet. Tap REFRESH and try again.',
 'GATELOG_VIEW':'You can look at GATELOG, but your role does not let you open it. Ask Jan.',
 'TRAFFIC_EDIT_VISIT':'Only a Gateman or Manager can change visits. Ask Jan.',
 'TRAFFIC_MANAGE_DELETE':'Only a Manager can delete visits. Ask Jan.',
 'TRAFFIC_EDIT_DEPART':'Only a Gateman or Manager can mark a vehicle departed. Ask Jan.',
 'BOOKING_INPUT':'Only someone who can book skips can do this. Ask Jan.',
 'SKIPS_MANAGE':'Only a Manager can change skip counts. Ask Jan.',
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
  const API=()=>window.YARD_HUB_SETTINGS_API||'';
  const roles=['OWNER','DEVACC','ADMIN','MANAGER','SUPERVISOR','MECHANIC','USER','SPECTATOR'];
  const editableByAdmin=['MANAGER','SUPERVISOR','MECHANIC','USER','SPECTATOR'];
  const roleLabels={OWNER:'OWNER · ROOT',DEVACC:'DEVACC',ADMIN:'ADMIN',MANAGER:'MANAGER',SUPERVISOR:'SUPERVISOR',MECHANIC:'MECHANIC',USER:'USER',SPECTATOR:'SPECTATOR'};
  const sections=[{key:'floor',label:'STAFF MANAGEMENT'},{key:'checkSheets',label:'DAILY'},{key:'repairMaintenance',label:'REPAIRS & MAINTENANCE'},{key:'repairMaintenanceMachinery',label:'R&M MACHINERY'}];
  const modes=['NONE','READ','INPUT','EDIT'];
  // The ten access departments (DEPARTMENTS redesign, 7 Dec 2026): the five
  // core rows plus Bulletin, Skips, Booking, Vehicles and Drivers. One
  // dropdown row per code in the role editor — never more. A user-created
  // department is grouping-only and never adds a row here.
  const yardDepartments=['SCPL','R&M','Management','SCFL','Traffic','Bulletin','Skips','Booking','Vehicles','Drivers'];
  const yardPermissionLevels=['OFF','READ ONLY','INPUT','EDIT','MANAGE'];
  // Visible names only: the stored department code stays the value everywhere.
  const yardDepartmentNames={SCPL:'Site Crew Picking Line (SCPL)','R&M':'Repair & Maintenance (R&M)',Management:'Management',SCFL:'Site Crew Floor (SCFL)',Traffic:'Traffic',Bulletin:'Bulletin Board (Bulletin)',Skips:'Skip Management (Skips)',Booking:'Booking (Booking)',Vehicles:'Vehicle Management (Vehicles)',Drivers:'Drivers'};
  const yardDepartmentName=code=>yardDepartmentNames[code]||code;
  // DEPARTMENTS round 4: departments are organisational groups of people;
  // access is per MENU AREA (hub tile). The role editor labels each row by
  // its menu area, with the stored department code shown small as the
  // source. Stored codes, the resolver and the gates are unchanged. SCFL
  // has no menu area; DAILY has no row at all and is not invented here.
  // The Drivers row is the Drivers department's vehicle access (user
  // decision 7 Dec 2026: ten rows kept).
  const yardMenuAreas={SCPL:'DOWNTIME',Traffic:'GATELOG','R&M':'R&M',Management:'STAFF MANAGEMENT',Bulletin:'BULLETIN',Skips:'SKIP MANAGEMENT',Booking:'BOOKING',Vehicles:'VEHICLE MANAGEMENT',Drivers:'VEHICLE MANAGEMENT — Drivers department',SCFL:'No menu area (SCFL)'};
  const yardMenuAreaLabel=code=>yardMenuAreas[code]||code;
  // One display string for a matrix row outside the editor: menu-area
  // label plus its stored code, without repeating SCFL or the Drivers label.
  const yardMenuAreaSummary=code=>code==='SCFL'?'No menu area (SCFL)':code==='Drivers'?'VEHICLE MANAGEMENT — Drivers department':yardMenuAreaLabel(code)+' ('+code+')';
  // Bulletin, Skips and Booking are universal menu areas, not organisational
  // homes: they have no tile in the DEPARTMENTS list, and roles homed to
  // one of them render under UNASSIGNED until repaired into a real home.
  const noTileDepartmentCodes=['Bulletin','Skips','Booking'];
  const tileDepartments=()=>sortedDepartments().filter(department=>!noTileDepartmentCodes.includes(String(department.code||'')));
  const departmentById=id=>(Array.isArray(state?.departments)?state.departments:[]).find(item=>String(item.id)===String(id||''));
  // A role counts as UNASSIGNED when it has no home department, or its home
  // is one of the three tile-less departments above.
  const roleIsUnassigned=role=>{if(!role?.homeDepartmentId)return true;const home=departmentById(role.homeDepartmentId);return !home||noTileDepartmentCodes.includes(String(home.code||''))};
  const yardLevelWords={'OFF':'no access','READ ONLY':'view only','INPUT':'view and add','EDIT':'view, add and edit','MANAGE':'full access'};
  // Staff departments and worksite roles (round 4): one shared list, drawn
  // from the same departments/roles data the DEPARTMENTS screen manages
  // (state.departments + state.yardRoles, which now carry homeDepartmentId
  // and homeDepartmentCode for every viewer). All departments, Drivers and
  // custom ones included; a staff member's worksite role must be an ACTIVE
  // role homed to their staff department (or no role assigned). The
  // display-only Wagon/Lorry/RoRo Driver is never a staff role.
  const staffDepartmentsList=()=>Array.isArray(state?.departments)?[...state.departments]:[];
  const staffRolesForDepartment=code=>(Array.isArray(state?.yardRoles)?state.yardRoles:[])
    .filter(role=>role.status==='ACTIVE'&&!role.displayOnly&&String(role.homeDepartmentCode||'')===String(code||''))
    .map(role=>role.name);
  const staffDepartmentRule=code=>{const roles=staffRolesForDepartment(code);return roles.length===1?{role:roles[0],roles,fixed:true}:{roles,fixed:false}};
  function syncStaffDepartmentOptions(){
    const select=$('yardHubStaffDepartment');if(!select)return;
    if(!staffDepartmentsList().length)return; // No state yet: keep the markup fallback options.
    const current=select.value;
    select.replaceChildren();
    staffDepartmentsList().forEach(department=>{const option=element('option','',department.name||department.code);option.value=department.code;select.appendChild(option)});
    select.value=staffDepartmentsList().some(department=>department.code===current)?current:(staffDepartmentsList()[0]?.code||'');
  }
  const allRoles=()=>[...roles.filter(role=>!(workingPayload?.retiredTiers||[]).includes(role)),...(Array.isArray(workingPayload?.customTiers)?workingPayload.customTiers:[])];
  let state=null,workingPayload=null,editingUsername=null,saving=false,myHubTier=null,myCanManageSettings=false,accessRefresh=null;
  let editingYardRoleId=null,editingYardRoleVersion=0,workingYardRolePermissions=[],yardRoleOriginal=null,myRootsAuthority=null,rootsState=null,editingYardRoleBulletinDefaulted=false;
  // DEPARTMENTS detail state: null = list, 'UNASSIGNED' = roles with no home
  // department, otherwise a department id. Department editor state below it.
  let openDepartmentId=null,editingDepartmentId=null,editingDepartmentVersion=0,editingDepartmentStatus='ACTIVE',departmentOriginal=null;
  let yardUserOriginal=null; // F-S19: ADD/EDIT USER dirty-check snapshot (copied from the worksite-role form).

  function currentSession(){return window.DowntimeCentral?.session||null}
  function currentUser(){return currentSession()?.user||null}
  function legacyTier(){return String(currentUser()?.tier||'USER').toUpperCase()}
  function rootAuthority(){return state?.rootsAuthority||myRootsAuthority||null}
  function rootDev(){return rootAuthority()==='DEV'}
  function canPermanentlyRemoveUsers(){
   // Any ROOTS authority (DEV, DEV1, ADMIN), plus the DEV root account by
   // tier when the session carries no ROOTS assignment: OWNER is held only
   // by the root, DEVACC is DEV-controlled and root-equivalent, and the DEV
   // username is protected. A legacy ADMIN tier alone does NOT confer this.
   if(isProtectedRoot())return true;
   const tier=String(myHubTier||currentUser()?.tier||'').toUpperCase();
   const username=String(currentUser()?.username||'').trim().toUpperCase();
   return username==='DEV'||['OWNER','DEVACC'].includes(tier);
  }
  function isProtectedRoot(){return ['DEV','DEV1','ADMIN'].includes(rootAuthority())}
  function isRootAdmin(){return rootDev()||myHubTier==='DEVACC'}
  function isSettingsAdmin(){return isProtectedRoot()}
  function syncStaffRoleOptions(){
    const department=$('yardHubStaffDepartment')?.value||'',select=$('yardHubStaffRole');
    if(!select)return;
    const rule=staffDepartmentRule(department),values=rule?.roles||[];
    select.replaceChildren();
    if(!values.length){const option=element('option','','NO WORKSITE ROLES IN THIS DEPARTMENT');option.value='';option.disabled=true;select.appendChild(option)}
    else values.forEach(value=>{const option=element('option','',value);option.value=value;select.appendChild(option)});
    const station=$('yardHubStaffStation'),locked=$('yardHubStaffStationLocked');
    if(station){station.disabled=department!=='SCPL';if(department!=='SCPL')station.value=''}
    if(locked){locked.disabled=department!=='SCPL';if(department!=='SCPL')locked.checked=false}
  }
  // The new-user WORKSITE ROLE picker, grouped by department (round 4):
  // one group per department tile, roles inside, UNASSIGNED last. Roles
  // homed to Bulletin, Skips or Booking sit under UNASSIGNED (no tile).
  // The display-only Wagon/Lorry/RoRo Driver is shown under Drivers,
  // disabled, so it is visible but can never be picked for a real user.
  function populateYardRoles(selectedId=''){
    const select=$('yardHubUserYardRole');if(!select)return false;
    select.replaceChildren();
    const roles=(Array.isArray(state?.yardRoles)?state.yardRoles:[]).filter(role=>role.status==='ACTIVE'||role.displayOnly===true);
    if(!roles.length){const option=element('option','','NO ACTIVE WORKSITE ROLES CONFIGURED');option.value='';option.disabled=true;select.appendChild(option);select.value='';return false}
    const placeholder=element('option','','SELECT A WORKSITE ROLE');placeholder.value='';placeholder.disabled=true;select.appendChild(placeholder);
    const groups=[];
    tileDepartments().forEach(department=>groups.push({label:department.name||department.code,roles:roles.filter(role=>String(role.homeDepartmentId||'')===String(department.id))}));
    groups.push({label:'UNASSIGNED',roles:roles.filter(role=>roleIsUnassigned(role))});
    let added=0;
    groups.forEach(group=>{
      if(!group.roles.length)return;
      const optgroup=document.createElement('optgroup');optgroup.label=group.label;
      group.roles.forEach(role=>{
        const option=element('option','',role.name+(role.displayOnly?' — DISPLAY ONLY UNTIL DAILY':(role.description?' — '+role.description:'')));
        option.value=role.id;option.disabled=role.displayOnly===true;
        if(option.disabled)option.title='Display only until DAILY exists. This role cannot be assigned to a user yet.';
        optgroup.appendChild(option);added+=1;
      });
      select.appendChild(optgroup);
    });
    // A role whose home department record is missing from state (defensive)
    // still appears, under UNASSIGNED, rather than vanishing from the list.
    const shown=new Set(Array.from(select.querySelectorAll('option')).map(option=>option.value));
    const missing=roles.filter(role=>role.id&&!shown.has(role.id));
    if(missing.length){
      const optgroup=document.createElement('optgroup');optgroup.label='UNASSIGNED';
      missing.forEach(role=>{const option=element('option','',role.name+(role.displayOnly?' — DISPLAY ONLY UNTIL DAILY':''));option.value=role.id;option.disabled=role.displayOnly===true;optgroup.appendChild(option);added+=1});
      select.appendChild(optgroup);
    }
    if(!added){const option=element('option','','NO ACTIVE WORKSITE ROLES CONFIGURED');option.value='';option.disabled=true;select.appendChild(option);select.value='';return false}
    select.value=roles.some(role=>role.id===selectedId&&role.displayOnly!==true)?selectedId:'';
    return true;
  }
  function setStatus(message,type=''){
    const node=$('yardHubSettingsStatus');
    if(!node)return;
    node.textContent=message||'';
    node.dataset.state=type;
  }
  function setBusy(value){
    saving=value;
    ['yardHubUserSave','yardHubUserStatus','yardHubTierSave','yardHubRoleSave','yardHubRoleAdd','yardHubDepartmentSave','yardHubDepartmentAdd','yardHubDepartmentRepair','yardHubIdentityResetExecute'].forEach(id=>{const b=$(id);if(b)b.disabled=value});
    document.querySelectorAll('#yardHubUsersList [data-remove-user]').forEach(b=>{b.disabled=value});
    const addUser=$('yardHubUserAdd');
    if(addUser)addUser.disabled=value||state?.canManageStaffUsers!==true||!(state?.yardRoles||[]).some(role=>role.status==='ACTIVE');
  }
  async function callApi(action,body={}){
    const session=currentSession();
    if(!session?.token)throw new Error('Your WS PILOT session has expired. Sign in again.');
    if(!API())throw new Error('WS PILOT Settings API is not configured.');
    const headers={'Content-Type':'application/json'};
    const key=String(window.DOWNTIME_CENTRAL_API_KEY||'').trim();
    if(key)headers.apikey=key;
    headers['x-downtime-session']=session.token;
    const response=await fetch(API(),{method:'POST',headers,body:JSON.stringify({action,...body})});
    let result={};try{result=await response.json()}catch{}
    if(!response.ok){const error=new Error(result.error||'WS PILOT Settings request failed.');error.status=response.status;throw error}
    return result;
  }
  async function refreshHubAccess(){
    const button=$('yardHubSettingsBtn');
    if(button){button.hidden=true;button.dataset.accessChecked='false';}
    myHubTier=null;myRootsAuthority=null;myCanManageSettings=false;
    window.DOWNTIME_ROOTS_AUTHORITY=null;window.syncStaffModuleAccess?.();
    if(!currentSession()?.token)return null;
    if(window.YARDHUB_GITHUB_OFFLINE===true){
      const user=currentSession()?.user||{};
      myHubTier=String(user.hubTier||user.tier||'USER').toUpperCase();
      myRootsAuthority=user.rootsAuthority||null;
      myCanManageSettings=false;
      window.DOWNTIME_ROOTS_AUTHORITY=myRootsAuthority;
      window.syncStaffModuleAccess?.();
      if(button)button.hidden=true;
      return {user,rootsAuthority:myRootsAuthority,canManageSettings:false,offline:true};
    }
    try{
      const result=await callApi('my-access');
      myHubTier=String(result.user?.hubTier||'USER').toUpperCase();
      myRootsAuthority=result.rootsAuthority||null;
      window.DOWNTIME_ROOTS_AUTHORITY=myRootsAuthority;window.syncStaffModuleAccess?.();
      myCanManageSettings=result.canManageSettings===true;
      if(button)button.hidden=true;
      return result;
    }catch(error){
      if(button)button.hidden=true;
      window.DOWNTIME_ROOTS_AUTHORITY=null;window.syncStaffModuleAccess?.();
      console.warn('WS PILOT access profile could not be refreshed.',error);
      return null;
    }
  }
  async function configureButton(){
    const button=$('yardHubSettingsBtn');
    if(!currentSession()?.token){
      if(button){button.hidden=true;button.dataset.accessChecked='false'}
      return null;
    }
    if(accessRefresh)return accessRefresh;
    accessRefresh=refreshHubAccess().finally(()=>{if(button)button.dataset.accessChecked='true';accessRefresh=null});
    return accessRefresh;
  }
  let presetRolesEnsured=false,departmentsRepairEnsured=false;
  // One shared departments/roles list for the STAFF workspace (round 4):
  // the staff form, the STAFF BY DEPARTMENT tiles and VIEW WORKSITE ROLES
  // in index.html read this instead of their own hardcoded five. Fallbacks
  // in index.html keep the old five when this bridge has never been set.
  function publishSharedDepartments(){
    if(!state)return;
    window.YARDHUB_SHARED_DEPARTMENTS={
      departments:(state.departments||[]).map(department=>({id:department.id,code:department.code,name:department.name})),
      roles:(state.yardRoles||[]).filter(role=>role.status==='ACTIVE'&&!role.displayOnly).map(role=>({name:role.name,homeDepartmentId:role.homeDepartmentId||null,homeDepartmentCode:role.homeDepartmentCode||null})),
      displayOnlyRoles:(state.yardRoles||[]).filter(role=>role.displayOnly===true).map(role=>({name:role.name,homeDepartmentId:role.homeDepartmentId||null,homeDepartmentCode:role.homeDepartmentCode||null}))
    };
  }
  async function loadState(){
    let result=await callApi('settings-state');
    // Round 4 flakiness fix: the departments are seeded SERVER-SIDE inside
    // settings-state now, whoever opens first — there is no ROOTS-only
    // client seed call any more, and no once-per-page-load flag to swallow
    // a failure. A failed seed comes back as departmentsSeedError and is
    // shown in plain words below (never the misleading "not set up yet"
    // message); entering DEPARTMENTS with an empty list reloads state,
    // which retries the server-side seed.
    state=result;
    publishSharedDepartments();
    if(!(result.departments||[]).length&&result.departmentsSeedError){
      setStatus(result.departmentsSeedError+' Open DEPARTMENTS again to retry.','error');
    }
    // ROOTS repair step (round 4, once per page load): give a home to any
    // role with none, re-home roles stuck under Bulletin/Skips/Booking,
    // and rename a stored "Driver" role in place. Best effort here — the
    // REPAIR ROLE HOMES button in DEPARTMENTS reports failures visibly.
    if(isProtectedRoot()&&Number(result.unassignedRoleCount||0)>0&&!departmentsRepairEnsured){
      departmentsRepairEnsured=true;
      try{await callApi('department-repair-homes');result=await callApi('settings-state');state=result;publishSharedDepartments()}
      catch(error){console.warn('Worksite Role home departments could not be repaired.',error)}
    }
    // The six STAFF operational roles are preset canonical Worksite Roles. Create any that
    // are missing once per page load (protected ROOTS only; existing roles are never changed).
    if(result.presetRolesMissing===true&&!presetRolesEnsured){
      presetRolesEnsured=true;
      try{await callApi('yard-role-presets');result=await callApi('settings-state')}
      catch(error){console.warn('Preset Worksite Roles could not be created.',error)}
    }
    state=result;
    publishSharedDepartments();
    myHubTier=String(result.user?.hubTier||myHubTier||'USER').toUpperCase();
    myRootsAuthority=result.rootsAuthority||myRootsAuthority||null;
    window.DOWNTIME_ROOTS_AUTHORITY=myRootsAuthority;window.syncStaffModuleAccess?.();
    myCanManageSettings=result.canManageYardRoles===true||result.canManageRoots===true;
    workingPayload=JSON.parse(JSON.stringify(result.tierPermissions));
    renderUsers();renderTierCards();renderDepartmentTiles();renderDepartmentDetail();updateTierSaveState();
    const addUser=$('yardHubUserAdd');
    if(addUser)addUser.disabled=saving||result.canManageStaffUsers!==true||!(result.yardRoles||[]).some(role=>role.status==='ACTIVE');
    const addDepartment=$('yardHubDepartmentAdd');if(addDepartment)addDepartment.hidden=!isProtectedRoot();
    const repairDepartments=$('yardHubDepartmentRepair');if(repairDepartments)repairDepartments.hidden=!isProtectedRoot();
    // DEPARTMENTS is visible to everyone who can open Staff Management
    // (ROOTS, or Management VIEW). Only ROOTS may add, edit or remove a
    // department, or create and edit Worksite Roles.
    const roleHome=$('yardHubSettingsRoles');
    if(roleHome)roleHome.hidden=!(isProtectedRoot()||result.canViewStaffUsers===true||result.canManageStaffUsers===true||result.canManageUserAccounts===true);
    const rootsHome=$('yardHubSettingsRoots');if(rootsHome)rootsHome.hidden=true;
    const tiersHome=$('yardHubSettingsTiers');if(tiersHome)tiersHome.hidden=true;
    const accessRoots=$('yardHubAccessRoots');if(accessRoots)accessRoots.hidden=!(rootDev()||rootAuthority()==='DEV1');
    const resetPanel=$('yardHubIdentityReset');
    if(resetPanel){
      resetPanel.hidden=!rootDev();
      if(rootDev()){
        if(!window.DowntimeCentral?.identityDiagnostics)resetPanel.hidden=true;
        else{
          try{
            const identityStatus=await window.DowntimeCentral.identityDiagnostics();
            resetPanel.hidden=identityStatus.resetCompleted===true||identityStatus.resetStatusAvailable!==true;
          }catch{resetPanel.hidden=true}
        }
      }
    }
    const addTier=$('yardHubCustomTierAdd');
    if(addTier)addTier.hidden=true; // Legacy tiers are retired (audit R2): never offered again.
    return result;
  }
  function setHomeVisible(settings){
    const hub=$('yardHub');if(!hub)return;
    const hero=hub.querySelector('.yard-hero'),grid=hub.querySelector('.yard-grid'),heading=hub.querySelector('.yard-modules-heading'),footer=hub.querySelector('.yard-hub-footer'),screen=$('yardHubSettingsScreen');
    [hero,grid,heading,footer].forEach(node=>{if(node)node.hidden=settings});
    if(screen)screen.hidden=!settings;
    if(settings){
      window.scrollTo({top:0,behavior:'instant'});
      requestAnimationFrame(()=>screen?.focus({preventScroll:true}));
    }else{
      window.scrollTo({top:0,behavior:'instant'});
      $('yardHubSettingsBtn')?.focus({preventScroll:true});
    }
  }
  function showSettingsHome(){
    openDepartmentId=null;
    $('yardHubSettingsHome').hidden=false;
    $('yardHubUsersView').hidden=true;
    $('yardHubRolesView').hidden=true;
    $('yardHubDepartmentView').hidden=true;
    $('yardHubRootsView').hidden=true;
    $('yardHubTiersView').hidden=true;
    $('yardHubUserModal').hidden=true;
    $('yardHubRoleModal').hidden=true;
    $('yardHubDepartmentModal').hidden=true;
    $('yardHubSettingsTitle').textContent='STAFF MANAGEMENT';
    setStatus('');
  }
  function openSettingsView(view){
    $('yardHubSettingsHome').hidden=true;
    $('yardHubUsersView').hidden=view!=='users';
    $('yardHubRolesView').hidden=view!=='departments';
    $('yardHubDepartmentView').hidden=view!=='department';
    $('yardHubRootsView').hidden=view!=='roots';
    $('yardHubTiersView').hidden=view!=='tiers';
    $('yardHubUserModal').hidden=true;
    $('yardHubRoleModal').hidden=true;
    $('yardHubDepartmentModal').hidden=true;
    $('yardHubSettingsTitle').textContent=view==='users'?'USERS':view==='departments'?'DEPARTMENTS':view==='department'?departmentDetailTitle():view==='roots'?'PROTECTED ROOTS':'TIERS';
    setStatus('');
    if(view==='users')renderUsers();
    if(view==='tiers')renderTierCards();
    // Round 4 retry: entering DEPARTMENTS with an empty list reloads state,
    // which retries the server-side seed — a failed seed is never left as
    // the final answer for the rest of the page load.
    if(view==='departments'){
      if(!(state?.departments||[]).length){loadState().catch(error=>setStatus(error.message||'Departments could not be loaded. Open DEPARTMENTS again to retry.','error'))}
      else renderDepartmentTiles();
    }
    if(view==='department')renderDepartmentDetail();
    if(view==='roots')loadRootsState().catch(error=>setStatus(error.message||'Unable to load ROOTS directory.','error'));
  }
  let settingsModalHistoryPushed=false;
  function settingsModalHistoryPush(){if(settingsModalHistoryPushed)return;if(window.YARDHUB_MODAL_HISTORY){window.YARDHUB_MODAL_HISTORY.push();settingsModalHistoryPushed=true}}
  function settingsModalHistoryBack(){if(!settingsModalHistoryPushed)return;settingsModalHistoryPushed=false;if(window.YARDHUB_MODAL_HISTORY)window.YARDHUB_MODAL_HISTORY.back()}
  async function openSettings(){
    setStatus('VERIFYING STAFF MANAGEMENT ACCESS…');
    try{
      // Load the authoritative GitHub-backed settings state before evaluating
      // module access. The lightweight offline access probe intentionally does
      // not claim canManageSettings, so it must not gate the Staff workspace.
      await configureButton();
      await loadState();
      const canOpenStaffManagement=
        isProtectedRoot()||
        state?.canViewStaffUsers===true||
        state?.canManageStaffUsers===true||
        state?.canManageUserAccounts===true;
      if(!canOpenStaffManagement)throw new Error('Management VIEW permission is required to access Staff & Management.');
      setHomeVisible(true);showSettingsHome();setStatus('');
    }catch(error){
      // Keep the failure visible in the YARDHUB workspace instead of leaving
      // the user on a launcher that says LIVE APPLICATION but does not open.
      setHomeVisible(true);showSettingsHome();
      setStatus(error.message||'Unable to open Staff & Management.','error');
    }
  }
  async function openStaffUserManagement(){
    setStatus('VERIFYING STAFF MANAGEMENT ACCESS…');
    try{
      await loadState();
      if(state?.canViewStaffUsers!==true)throw new Error('Management VIEW permission is required to access USER accounts.');
      const hub=$('yardHub');if(hub){hub.hidden=false;hub.style.display='block'}
      const shell=document.querySelector('.shell');if(shell)shell.style.display='none';
      setHomeVisible(true);openSettingsView('users');
      const addUser=$('yardHubUserAdd');
      if(addUser)addUser.hidden=state?.canManageStaffUsers!==true;
      setStatus('');
    }catch(error){setStatus(error.message||'Unable to open USER management.','error')}
  }
  window.openYardHubStaffManagementUsers=openStaffUserManagement;
  async function closeSettings(){
    if(hasUnsavedTierChanges()&&!(await window.yardhubConfirm({title:'Discard unsaved permission changes?',body:'You changed WS PILOT permissions but did not save them. Leave without saving?',confirmLabel:'DISCARD CHANGES',danger:true})))return;
    setHomeVisible(false);showSettingsHome();setStatus('');
  }
  function closeStaffManagementWorkspace(){
    // The STAFF workspace has no pending WS PILOT permission editor state.
    // Returning from STAFF must not trigger the separate Settings discard prompt.
    setHomeVisible(false);showSettingsHome();setStatus('');
  }
  function returnToStaffManagementHome(){
    // Return from the operational STAFF directory to the STAFF AND MANAGEMENT submenu hub.
    const shell=document.querySelector('.shell');if(shell){shell.classList.remove('staff-workspace-active');shell.style.display='none'}
    const hub=$('yardHub');if(hub){hub.hidden=false;hub.style.display='block'}
    setHomeVisible(true);showSettingsHome();setStatus('');
    // Round 4: refresh from the server on return, so the home counts and
    // the shared departments/roles list are never stale after work done in
    // the STAFF workspace (a new department or role created while away).
    loadState().catch(error=>setStatus(error.message||'Staff Management could not be refreshed.','error'));
    window.dispatchEvent(new Event('yard-hub:shown'));
  }
  function hasUnsavedTierChanges(){return !!state&&JSON.stringify(workingPayload)!==JSON.stringify(state.tierPermissions)}
  function canEditRole(role){
    if(['OWNER','DEVACC'].includes(role))return false;
    if(isRootAdmin())return true;
    return myHubTier==='ADMIN'&&editableByAdmin.includes(role);
  }
  function element(tag,className,text){
    const node=document.createElement(tag);
    if(className)node.className=className;
    if(text!==undefined)node.textContent=String(text);
    return node;
  }
  function userIsProtected(user){
    return String(user.username||'').toUpperCase()==='DEV'||user.legacyTier==='OWNER'||Boolean(user.rootsClass||user.rootsStatus);
  }
  // Audit fix M2: mirror the server's assign cap (settings-api assign-user-role,
  // which refuses a role whose department permissions exceed the assigning
  // user's own authority). The actor's own matrix comes from their assigned
  // role in the catalogue; ROOTS actors are not capped here — the server
  // applies the ROOTS-target rules to them instead. SCFL is skipped: it maps
  // to no module, so the server does not count it either. A missing Bulletin
  // row resolves to INPUT on both sides. Returns true when the candidate
  // role must not be offered to this actor.
  function roleExceedsActorAuthority(candidateRole){
    if(isProtectedRoot())return false;
    const me=(state?.users||[]).find(item=>String(item.username||'').toLowerCase()===String(currentUser()?.username||'').toLowerCase());
    const actorRole=(state?.roleCatalogue||[]).find(role=>role.id===me?.yardRoleId);
    if(!actorRole)return false; // No own role to cap against: let the server decide (403 is surfaced).
    const actorRows=Array.isArray(actorRole.permissions)?actorRole.permissions:[];
    const candidateRows=Array.isArray(candidateRole?.permissions)?candidateRole.permissions:[];
    const levelOf=(rows,department)=>{
      const row=rows.find(item=>item.department===department);
      if(!row)return department==='Bulletin'?'INPUT':'OFF';
      return yardRoleLevel(row);
    };
    const flagsOf=level=>({'OFF':[false,false,false,false],'READ ONLY':[true,false,false,false],'INPUT':[true,true,false,false],'EDIT':[true,true,true,false],'MANAGE':[true,true,true,true]}[level]||[false,false,false,false]);
    for(const department of yardDepartments){
      if(department==='SCFL')continue;
      // The Main Operator override (resolver) grants the actor SCPL MANAGE
      // whatever their stored SCPL row says; cap against the effective level.
      const actorLevel=String(actorRole.name||'').trim().toLowerCase()==='main operator'&&department==='SCPL'?'MANAGE':levelOf(actorRows,department);
      const candidateLevel=levelOf(candidateRows,department);
      const actorFlags=flagsOf(actorLevel),candidateFlags=flagsOf(candidateLevel);
      if(candidateFlags.some((flag,index)=>flag===true&&actorFlags[index]!==true))return true;
    }
    return false;
  }
  // Audit fix E: preset levels for the six fixed roles (settings-api
  // worksiteRoleHomeLevels + bulletinPresetRow). Used to flag a stored role
  // whose matrix differs from the current preset — never to rewrite it.
  // Audit fix E (extended): preset levels for the six fixed roles, now with
  // the Skips/Booking rows (DESIGN §5.3). Display/diff only — never rewrites.
  // Round 4: "Driver" is now "Machine Operator/Driver" (same matrix:
  // Vehicles EDIT, rest OFF); the old "Driver" key stays as an alias for a
  // stored role the repair step has not renamed yet. The display-only
  // Wagon/Lorry/RoRo Driver expects all OFF.
  const yardRolePresetLevels={
    'Manager':{Management:'MANAGE',Bulletin:'MANAGE',Skips:'MANAGE',Booking:'MANAGE'},
    'Mechanic':{'R&M':'EDIT',Bulletin:'INPUT',Skips:'INPUT',Booking:'READ ONLY'},
    'Picking Line Crew':{SCPL:'INPUT',Bulletin:'INPUT',Skips:'OFF',Booking:'OFF'},
    'Floor Crew':{SCFL:'INPUT',Bulletin:'INPUT',Skips:'OFF',Booking:'OFF'},
    'Gateman':{Traffic:'EDIT',Bulletin:'INPUT',Skips:'READ ONLY',Booking:'READ ONLY'},
    'Main Operator':{SCPL:'MANAGE',Bulletin:'INPUT',Skips:'READ ONLY',Booking:'READ ONLY'},
    'Machine Operator/Driver':{Vehicles:'EDIT'},
    'Driver':{Vehicles:'EDIT'},
    'Wagon/Lorry/RoRo Driver':{}
  };
  function yardRolePresetDifferences(role){
    const preset=yardRolePresetLevels[role?.name]||yardRolePresetLevels[Object.keys(yardRolePresetLevels).find(name=>name.toLowerCase()===String(role?.name||'').trim().toLowerCase())||''];
    if(!preset)return [];
    const rows=Array.isArray(role.permissions)?role.permissions:[];
    const diffs=[];
    for(const department of yardDepartments){
      if(department==='Vehicles'&&!('Vehicles' in preset))continue;
      const row=rows.find(item=>item.department===department);
      // Effective stored level: missing Bulletin row resolves to INPUT, and
      // a Main Operator's SCPL row is overridden to MANAGE by the resolver.
      const stored=!row?(department==='Bulletin'?'INPUT':'OFF')
        :String(role.name||'').trim().toLowerCase()==='main operator'&&department==='SCPL'?'MANAGE':yardRoleLevel(row);
      const expected=preset[department]||'OFF';
      if(stored!==expected)diffs.push(yardMenuAreaSummary(department)+' is '+stored+', preset is '+expected);
    }
    return diffs;
  }
  function renderUsers(){
    const host=$('yardHubUsersList');if(!host||!state)return;
    host.replaceChildren();
    const users=Array.isArray(state.users)?state.users:[];
    if(!users.length){host.appendChild(element('p','yard-hub-empty','No central user accounts found.'));return}
    const me=String(currentUser()?.username||'').toLowerCase();
    users.forEach(user=>{
      const row=element('article','yard-hub-user-row');
      row.dataset.username=user.username;
      const identity=element('div','yard-hub-user-identity');
      identity.appendChild(element('strong','',user.displayName||user.username));
      identity.appendChild(element('small','',user.username));
      const meta=element('div','yard-hub-user-meta');
      meta.appendChild(element('span','yard-hub-tier-tag',user.yardRoleId?'WORKSITE ROLE · '+((state.yardRoles||[]).find(role=>role.id===user.yardRoleId)?.name||'ASSIGNED'):'LEGACY WS PILOT · '+(user.hubTier||'USER')));
      meta.appendChild(element('span','yard-hub-legacy-tag','DOWNTIME · '+(user.legacyTier||'NO LEGACY TIER')));
      meta.appendChild(element('span',user.provisioningState==='YARD_ROLE_PENDING'?'yard-hub-status off':user.enabled===false?'yard-hub-status off':'yard-hub-status',user.provisioningState==='YARD_ROLE_PENDING'?'PENDING SETUP':user.enabled===false?'DISABLED':'ACTIVE'));
      if(user.rootsStatus==='REVOKED')meta.appendChild(element('span','yard-hub-legacy-tag','ROOTS · REVOKED'));
      const actions=element('div','yard-hub-user-actions');
      const protectedUser=userIsProtected(user)&&!rootDev();
      const isSelf=String(user.username).toLowerCase()===me;
      const edit=element('button','yard-hub-small-button','EDIT');
      edit.type='button';edit.disabled=saving||isSelf||protectedUser||(!state.canManageUserAccounts&&state.canAssignUserRoles!==true);
      edit.title=isSelf?'Use a different administrator account to edit this account.':protectedUser?'Protected tier account.':'Edit user';
      edit.addEventListener('click',()=>openUserModal(user));
      actions.appendChild(edit);
      const status=element('button','yard-hub-small-button '+(user.enabled===false?'':'danger'),user.provisioningState==='YARD_ROLE_PENDING'?'COMPLETE SETUP':user.enabled===false?'RE-ENABLE':'DISABLE');
      status.type='button';status.disabled=saving||state.canManageUserAccounts!==true||isSelf||protectedUser||(String(user.username).toUpperCase()==='DEV')||user.legacyTier==='OWNER';
      status.addEventListener('click',()=>setUserEnabled(user,user.enabled===false));
      actions.appendChild(status);
      if(canPermanentlyRemoveUsers()&&String(user.username).toUpperCase()!=='DEV'&&user.legacyTier!=='OWNER'&&!user.rootsClass&&!isSelf&&/^[0-9a-f-]{36}$/i.test(String(user.userId||''))){
        const remove=element('button','yard-hub-small-button danger','REMOVE');
        remove.type='button';remove.disabled=saving;remove.dataset.removeUser=user.username;
        remove.title='Permanently remove this USER account';
        remove.addEventListener('click',()=>openRemoveUserModal(user));
        actions.appendChild(remove);
      }
      row.append(identity,meta,actions);
      if(rootAuthority()==='DEV1'&&user.userId&&user.staffId&&!user.rootsClass&&user.enabled!==false&&user.provisioningState!=='YARD_ROLE_PENDING'){
        const rootButton=element('button','yard-hub-small-button','ASSIGN ADMIN ROOTS');rootButton.type='button';rootButton.disabled=saving;
        rootButton.addEventListener('click',async()=>{
          if(!(await window.yardhubConfirm({title:'Assign ADMIN authority?',body:'Assign protected ADMIN authority to '+user.username+'? They will be able to manage admins.',confirmLabel:'ASSIGN ADMIN',danger:true})))return;
          setBusy(true);setStatus('ASSIGNING ADMIN ROOTS…');
          try{await callApi('roots-manage',{userId:user.userId,staffId:user.staffId,lifecycleAction:'ASSIGN',rootsClass:'ADMIN',version:user.rootsStatus==='REVOKED'?user.rootsVersion:undefined});await loadState();setStatus('ADMIN ROOTS ASSIGNED.','ok')}
          catch(error){setStatus(error.message||'Unable to assign ADMIN ROOTS.','error')}
          finally{setBusy(false)}
        });
        actions.appendChild(rootButton);
      }
      if((isProtectedRoot()||state.canAssignUserRoles===true)&&user.userId&&user.staffId&&(!user.rootsClass||rootAuthority()==='DEV')&&String(user.username).toUpperCase()!=='DEV'&&user.enabled!==false&&user.provisioningState!=='YARD_ROLE_PENDING'){
        const assign=element('div','yard-hub-user-role-assignment');
        const select=document.createElement('select');select.setAttribute('aria-label','WORKSITE ROLE for '+user.username);
        // Round 4: the display-only Wagon/Lorry/RoRo Driver is never
        // offered for assignment (it is DRAFT until DAILY exists).
        (state.yardRoles||[]).filter(role=>role.displayOnly!==true).forEach(role=>{const option=element('option','',role.name+(role.description?' — '+role.description:''));option.value=role.id;option.disabled=roleExceedsActorAuthority(role);if(option.disabled)option.title='This role exceeds your own authority — only DEV can assign it.';select.appendChild(option)});
        select.value=(state.yardRoles||[]).some(role=>role.id===user.yardRoleId&&role.displayOnly!==true)?user.yardRoleId:((state.yardRoles||[]).filter(role=>role.displayOnly!==true)[0]?.id||'');
        select.disabled=saving||!(state.yardRoles||[]).length;
        const assignButton=element('button','yard-hub-small-button',user.yardRoleId?'ASSIGN / CHANGE ROLE':'ASSIGN WORKSITE ROLE');
        assignButton.type='button';assignButton.disabled=saving||!select.value;
        assignButton.addEventListener('click',async()=>{
          if(!select.value)return;
          setBusy(true);setStatus('ASSIGNING WORKSITE ROLE…');
          try{
            await callApi('assign-user-role',{userId:user.userId,yardRoleId:select.value,assignmentVersion:Number(user.yardRoleVersion||0)||undefined});
            await loadState();
            const persistedUser=state.users.find(item=>String(item.userId||'').toLowerCase()===String(user.userId).toLowerCase());
            if(!persistedUser||String(persistedUser.yardRoleId||'')!==String(select.value))throw new Error('GitHub accepted the WORKSITE ROLE assignment, but a fresh private-repository read did not confirm it. Assignment is NOT confirmed.');
            setStatus('WORKSITE ROLE ASSIGNMENT SAVED AND VERIFIED FROM THE PRIVATE GITHUB REPOSITORY.','ok');
          }
          catch(error){setStatus(error.message||'Unable to assign WORKSITE ROLE.','error')}
          finally{setBusy(false)}
        });
        assign.append(select,assignButton);row.appendChild(assign);
      }
      host.appendChild(row);
    });
  }
  function allowedHubTiers(existingTier,username,legacyTier){
    if(isRootAdmin()){
      const options=allRoles().filter(role=>role!=='OWNER'&&(role!=='DEVACC'||rootDev()));
      if(existingTier==='DEVACC'&&!options.includes('DEVACC'))options.unshift('DEVACC');
      if(username?.toUpperCase()==='DEV'||existingTier==='OWNER'||legacyTier==='OWNER')return ['OWNER'];
      return options;
    }
    return editableByAdmin.slice();
  }
  function openUserModal(user=null){
    if(user&&String(user.username).toLowerCase()===String(currentUser()?.username||'').toLowerCase()){
      setStatus('Use a different administrator account to modify your own user record.','error');return;
    }
    if(user&&userIsProtected(user)&&!isRootAdmin()){
      setStatus('This user has a protected WS PILOT tier.','error');return;
    }
    const canManageCentralUsers=state?.canManageCentralUsers===true;
    const isPending=user?.provisioningState==='YARD_ROLE_PENDING';
    const isCanonical=Boolean(user?.yardRoleId);
    if(!user&&state?.canManageStaffUsers!==true){setStatus('Management MANAGE permission is required to create USER identities.','error');return}
    if(user&&state?.canManageUserAccounts!==true&&state?.canAssignUserRoles!==true){setStatus('Your account cannot manage this USER identity.','error');return}
    editingUsername=user?String(user.username):null;
    $('yardHubUserForm').reset();
    $('yardHubStaffFields').hidden=!!user;
    $('yardHubLegacyTierField').hidden=!user||isPending||isCanonical;
    $('yardHubUserYardRoleField').hidden=!!user&&!isPending&&!(user.userId&&user.staffId);
    $('yardHubStaffDepartment').value='SCPL';syncStaffDepartmentOptions();if(!$('yardHubStaffDepartment').value)$('yardHubStaffDepartment').value='SCPL';syncStaffRoleOptions();
    $('yardHubStaffRole').value='Main Operator';$('yardHubStaffStation').value='';
    $('yardHubStaffStationLocked').checked=false;$('yardHubStaffOnSite').checked=true;
    const hasRoles=populateYardRoles(user?.requestedYardRoleId||user?.yardRoleId||'');
    $('yardHubUserYardRole').disabled=isPending||state?.canAssignUserRoles!==true;
    $('yardHubUserModal').hidden=false;settingsModalHistoryPush();
    $('yardHubUserModalTitle').textContent=user?'EDIT USER':'ADD USER';
    $('yardHubUserUsername').value=user?.username||'';
    $('yardHubUserUsername').disabled=!!user||(!canManageCentralUsers&&state?.canManageStaffUsers!==true);
    $('yardHubUserDisplay').value=user?.displayName||'';
    $('yardHubUserDisplay').disabled=state?.canManageUserAccounts!==true||isPending;
    $('yardHubUserPin').value='';
    $('yardHubUserPin').required=!user;
    $('yardHubUserPin').disabled=state?.canManageUserAccounts!==true||isPending;
    $('yardHubUserPin').placeholder=user?'Leave blank to keep current PIN':'4–8 digit PIN';
    $('yardHubUserEnabled').checked=user?.enabled!==false;
    $('yardHubUserEnabled').disabled=state?.canManageUserAccounts!==true;
    $('yardHubUserDowntimeTier').textContent=user?(user.legacyTier||'NO LEGACY TIER'):'NO LEGACY TIER · NEW IDENTITY';
    $('yardHubUserHubTier').replaceChildren();
    allowedHubTiers(user?.hubTier,user?.username||'',user?.legacyTier).forEach(role=>{
      const option=element('option','',roleLabels[role]||role);option.value=role;
      $('yardHubUserHubTier').appendChild(option);
    });
    $('yardHubUserHubTier').value=user?.hubTier||'USER';
    if(isPending)$('yardHubUserYardRole').value=user?.requestedYardRoleId||'';
    $('yardHubUserModalHint').textContent=isPending
      ?'This user and staff profile are saved but not active yet. Choose their job role, then turn the account on.'
      :isCanonical
        ?'The job role decides what this user can open. Old WS PILOT tiers do not apply to this user.'
        :user
          ?'This is an older account. Its old settings are kept as they are, and its user and staff history stay saved.'
          :hasRoles
            ?'A new user gets a staff profile and one job role. No old tier is given.'
            :'No job roles are active yet, so new users cannot be added. Create or turn on a Worksite Role first.';
    yardUserOriginal=JSON.stringify({username:$('yardHubUserUsername').value,display:$('yardHubUserDisplay').value,yardRole:$('yardHubUserYardRole').value,enabled:$('yardHubUserEnabled').checked,department:$('yardHubStaffDepartment').value,staffRole:$('yardHubStaffRole').value,station:$('yardHubStaffStation').value,stationLocked:$('yardHubStaffStationLocked').checked,onSite:$('yardHubStaffOnSite').checked});
    $('yardHubUserSave').textContent=user?'SAVE USER':'ADD USER';
    $('yardHubUserSave').disabled=!user&&!hasRoles;
    $('yardHubUserStatus').hidden=!user||state?.canManageUserAccounts!==true;
    if(user)$('yardHubUserStatus').textContent=user.enabled===false?'RE-ENABLE ACCOUNT':'DISABLE ACCOUNT';
    $('yardHubUserUsername').focus();
  }
  let removingUser=null;
  function openRemoveUserModal(user){
    if(saving||!state||!canPermanentlyRemoveUsers())return;
    if(String(user.username).toLowerCase()===String(currentUser()?.username||'').toLowerCase()){setStatus('You cannot remove the account you are signed in with.','error');return}
    removingUser=user;
    $('yardHubUserRemoveName').textContent=(user.displayName||user.username)+' · '+user.username;
    $('yardHubUserRemoveConfirmLabel').firstChild.textContent='TYPE '+user.username+' TO CONFIRM';
    const input=$('yardHubUserRemoveConfirm');input.value='';input.placeholder=user.username;
    const staffInput=$('yardHubUserRemoveStaffConfirm');if(staffInput)staffInput.value='';
    $('yardHubUserRemoveExecute').disabled=true;$('yardHubUserRemoveHint').textContent='';
    $('yardHubUserRemoveModal').hidden=false;settingsModalHistoryPush();input.focus();
  }
  function closeRemoveUserModal(){
    $('yardHubUserRemoveModal').hidden=true;removingUser=null;settingsModalHistoryBack();
    $('yardHubUserRemoveForm').reset();
  }
  async function removeUser(event){
    event.preventDefault();
    const user=removingUser;
    if(saving||!state||!user||!canPermanentlyRemoveUsers())return;
    const typed=String($('yardHubUserRemoveConfirm').value||'');
    if(typed!==user.username){$('yardHubUserRemoveHint').textContent='Type '+user.username+' exactly to confirm.';return}
    const staffConfirmation=String($('yardHubUserRemoveStaffConfirm')?.value||'');
    const remove=window.removeDowntimeCentralUserFromYardHub;
    if(typeof remove!=='function'){$('yardHubUserRemoveHint').textContent='USER removal bridge is unavailable. Refresh and try again.';return}
    setBusy(true);$('yardHubUserRemoveExecute').disabled=true;setStatus('REMOVING '+user.username+'…');
    try{
      const result=await remove(user.userId,user.username,typed,staffConfirmation);
      state.centralVersion=Number(result.version||state.centralVersion+1);
      await loadState();
      if(state.users.some(item=>String(item.userId||'').toLowerCase()===String(user.userId).toLowerCase()))throw new Error('GitHub accepted the removal, but a fresh private-repository read still lists the USER. Removal is NOT confirmed.');
      if(result.staffName){try{if(typeof window.deleteOperatorOriginalPhoto==='function')await window.deleteOperatorOriginalPhoto(result.staffName)}catch{}}
      closeRemoveUserModal();
      const staffNote=result.staffOutcome==='DELETED_WITH_USER'?' Linked STAFF profile '+result.staffName+' permanently deleted.':result.staffOutcome==='DELETED_PENDING_PAIR'?' Pending STAFF profile '+result.staffName+' deleted.':'';
      const photoNote=(result.staffPhotoObjectRemoved?' Staff photo deleted.':'')+(result.staffGithubOriginalDeleted?' GitHub original photo deleted.':'');
      setStatus('USER '+user.username+' PERMANENTLY REMOVED. Sessions revoked. Verified from the private GitHub repository.'+staffNote+photoNote,'ok');
    }catch(error){
      $('yardHubUserRemoveHint').textContent=error.message||'Unable to remove the USER.';
      setStatus(error.message||'Unable to remove the USER.','error');
      try{await loadState()}catch{}
      $('yardHubUserRemoveExecute').disabled=String($('yardHubUserRemoveConfirm').value||'')!==user.username;
    }finally{setBusy(false);if(removingUser)$('yardHubUserRemoveExecute').disabled=String($('yardHubUserRemoveConfirm').value||'')!==removingUser.username}
  }
  function userFormSnapshot(){return JSON.stringify({username:$('yardHubUserUsername').value,display:$('yardHubUserDisplay').value,yardRole:$('yardHubUserYardRole').value,enabled:$('yardHubUserEnabled').checked,department:$('yardHubStaffDepartment').value,staffRole:$('yardHubStaffRole').value,station:$('yardHubStaffStation').value,stationLocked:$('yardHubStaffStationLocked').checked,onSite:$('yardHubStaffOnSite').checked})}
  async function closeUserModal(){
    const modal=$('yardHubUserModal');if(!modal||modal.hidden)return;
    if(yardUserOriginal!==null&&userFormSnapshot()!==yardUserOriginal&&!(await window.yardhubConfirm({title:'Discard unsaved user changes?',body:'You changed this user but did not save. Leave without saving?',confirmLabel:'DISCARD CHANGES',danger:true})))return;
    modal.hidden=true;editingUsername=null;yardUserOriginal=null;settingsModalHistoryBack();
    $('yardHubUserForm').reset();
  }
  async function saveUser(event){
    event.preventDefault();
    if(saving||!state)return;
    const username=String($('yardHubUserUsername').value||'').trim();
    const displayName=String($('yardHubUserDisplay').value||'').trim();
    const hubTier=String($('yardHubUserHubTier').value||'USER').toUpperCase();
    const pin=String($('yardHubUserPin').value||'');
    const enabled=$('yardHubUserEnabled').checked;
    const existing=editingUsername?state.users.find(user=>String(user.username).toLowerCase()===editingUsername.toLowerCase()):null;
    const isNew=!existing;
    const pendingProvisioning=existing?.provisioningState==='YARD_ROLE_PENDING';
    const canonicalIdentity=Boolean(existing?.userId&&existing?.staffId);
    if(existing&&!canonicalIdentity){setStatus('Legacy account profiles are read-only. New access must be provisioned as a linked USER + STAFF and assigned a canonical WORKSITE ROLE.','error');return}
    const canonicalLinkedIdentity=canonicalIdentity&&!pendingProvisioning;
    const requestedYardRoleId=String($('yardHubUserYardRole')?.value||existing?.requestedYardRoleId||existing?.yardRoleId||'');
    const yardRoleChanged=canonicalLinkedIdentity&&requestedYardRoleId!==String(existing?.yardRoleId||'');
    const downtimeTier=existing?.legacyTier??null;
    const centralChanges=!pendingProvisioning&&(!existing||
      displayName!==(existing.displayName||existing.username)||
      pin.length>0||
      enabled!==(existing.enabled!==false));
    if(centralChanges&&state.canManageUserAccounts!==true){
      setStatus('Staff Management MANAGE is required to maintain ordinary USER account details. Protected accounts remain DEV-controlled.','error');return;
    }
    if(!/^[A-Za-z0-9_.-]{2,32}$/.test(username)){setStatus('Username must be 2–32 letters, numbers, dots, underscores or hyphens.','error');return}
    if(!displayName||displayName.length>80){setStatus('Enter a display name of up to 80 characters.','error');return}
    if(pin&&(!/^[0-9]{4,8}$/.test(pin))){setStatus('PIN must contain 4–8 digits.','error');return}
    if(!editingUsername&&!pin){setStatus('A PIN is required for a new user.','error');return}
    if(isNew||pendingProvisioning||yardRoleChanged){
      // Round 4: only an ACTIVE, assignable role may be chosen — the
      // display-only Wagon/Lorry/RoRo Driver is never a real assignment.
      if(!requestedYardRoleId||!(state?.yardRoles||[]).some(role=>role.id===requestedYardRoleId&&role.status==='ACTIVE'&&role.displayOnly!==true)){setStatus('Select an active canonical WORKSITE ROLE.','error');return}
    }else if(!canonicalIdentity&&!allRoles().includes(hubTier)){setStatus('Select a valid legacy WS PILOT tier.','error');return}
    if(!canonicalIdentity&&!isRootAdmin()&&!editableByAdmin.includes(hubTier)&&(hubTier!==existing?.hubTier)){
      setStatus('ADMIN may assign only MANAGER, SUPERVISOR, USER and SPECTATOR WS PILOT tiers.','error');return;
    }
    if(hubTier==='OWNER'&&username.toUpperCase()!=='DEV'&&existing?.legacyTier!=='OWNER'){setStatus('DEV is the only OWNER account.','error');return}
    if(hubTier==='DEVACC'&&(!isRootAdmin()||!rootDev())){setStatus('Only root DEV can assign the DEVACC WS PILOT tier.','error');return}
    const userData={username,displayName,tier:downtimeTier,enabled};
    if(pin)userData.pin=pin;
    if(isNew){
      userData.requestedYardRoleId=requestedYardRoleId;
      userData.idempotencyKey=crypto.randomUUID();
      userData.staff={
        department:$('yardHubStaffDepartment').value,
        onSiteRole:$('yardHubStaffRole').value,
        station:$('yardHubStaffStation').value.trim(),
        stationLocked:$('yardHubStaffStationLocked').checked,
        onSite:$('yardHubStaffOnSite').checked
      };
    }
    setBusy(true);setStatus(centralChanges?'SAVING CENTRAL USER…':'SAVING WS PILOT TIER…');
    let centralSaved=false;
    let provisionedUserId=existing?.userId||null;
    try{
      if(centralChanges){
        const saveCentralUser=window.saveDowntimeCentralUserFromYardHub;
        if(typeof saveCentralUser!=='function')throw new Error('Central user mutation bridge is unavailable. Refresh and try again.');
        const saved=await saveCentralUser(userData);
        provisionedUserId=saved.userId||provisionedUserId;
        state.centralVersion=Number(saved.version||state.centralVersion+1);
        centralSaved=true;
      }
      if(isNew||pendingProvisioning){
        if(!/^[0-9a-f-]{36}$/i.test(String(provisionedUserId||'')))throw new Error('Provisioned immutable USER ID is missing. The account remains inactive.');
        await callApi('assign-user-role',{userId:provisionedUserId,yardRoleId:requestedYardRoleId});
        if(enabled){
          const activate=window.activateDowntimeCentralUserFromYardHub;
          if(typeof activate!=='function')throw new Error('USER activation bridge is unavailable. The account remains inactive.');
          const activated=await activate(provisionedUserId);
          state.centralVersion=Number(activated.version||state.centralVersion+1);
        }
      }else if(canonicalLinkedIdentity&&yardRoleChanged){
        await callApi('assign-user-role',{userId:existing.userId,yardRoleId:requestedYardRoleId,assignmentVersion:existing.yardRoleVersion});
      }else if(!canonicalIdentity){
        const assigned=await callApi('save-user-tier',{username,tier:hubTier,version:state.permissionVersion});
        state.permissionVersion=Number(assigned.version||state.permissionVersion+1);
      }
      await loadState();
      const persistedUser=state.users.find(user=>String(user.username).toLowerCase()===username.toLowerCase());
      if(!persistedUser||String(persistedUser.displayName||persistedUser.username)!==displayName||persistedUser.enabled!==enabled){
        throw new Error('The GitHub save response was received, but a fresh private-repository read did not confirm the USER details. The account change is NOT confirmed as saved.');
      }
      if(requestedYardRoleId&&String(persistedUser.yardRoleId||persistedUser.requestedYardRoleId||'')!==requestedYardRoleId){
        throw new Error('The GitHub save response was received, but a fresh private-repository read did not confirm the requested WORKSITE ROLE. The account change is NOT confirmed as saved.');
      }
      if(!canonicalIdentity&&String(persistedUser.hubTier||'').toUpperCase()!==hubTier){
        throw new Error('The GitHub save response was received, but a fresh private-repository read did not confirm the WS PILOT tier. The change is NOT confirmed as saved.');
      }
      yardUserOriginal=null;closeUserModal();
      setStatus((isNew||pendingProvisioning)&&!enabled
        ?'USER + STAFF SAVED WITH A PENDING WORKSITE ROLE AND VERIFIED FROM THE PRIVATE GITHUB REPOSITORY. ACCOUNT REMAINS INACTIVE.'
        :(isNew||pendingProvisioning)?'USER, STAFF AND CANONICAL WORKSITE ROLE VERIFIED FROM THE PRIVATE GITHUB REPOSITORY.'
        :yardRoleChanged?'CANONICAL WORKSITE ROLE REASSIGNED AND VERIFIED FROM THE PRIVATE GITHUB REPOSITORY.':canonicalIdentity?'CANONICAL USER AND LINKED STAFF DETAILS VERIFIED FROM THE PRIVATE GITHUB REPOSITORY.':'LEGACY USER AND WS PILOT SETTINGS VERIFIED FROM THE PRIVATE GITHUB REPOSITORY.','ok');
    }catch(error){
      const detail=centralSaved||error?.centralUserSaved
        ?'Central USER + STAFF record was saved, but WORKSITE ROLE assignment or activation did not complete. Refresh the user list before retrying. '
        :'';
      setStatus(detail+(error.message||'Unable to save the user account.'),'error');
      try{await loadState()}catch{}
    }finally{setBusy(false)}
  }
  async function setUserEnabled(user,enabled){
    if(saving||!state||state.canManageUserAccounts!==true||String(user.username).toLowerCase()===String(currentUser()?.username||'').toLowerCase())return;
    const action=enabled?'RE-ENABLE':'DISABLE';
    if(!(await window.yardhubConfirm({title:action+' this account?',body:action+' '+user.username+'? This will sign them out of every device they are signed in on.',confirmLabel:action+' ACCOUNT',danger:true})))return;
    setBusy(true);setStatus((enabled?'RE-ENABLING ':'DISABLING ')+user.username+'…');
    try{
      if(user.provisioningState==='YARD_ROLE_PENDING'&&enabled){
        if(!user.requestedYardRoleId)throw new Error('The pending USER has no requested canonical WORKSITE ROLE.');
        if(!/^[0-9a-f-]{36}$/i.test(String(user.userId||'')))throw new Error('Pending USER has no immutable USER ID.');
        await callApi('assign-user-role',{userId:user.userId,yardRoleId:user.requestedYardRoleId});
        const activate=window.activateDowntimeCentralUserFromYardHub;
        if(typeof activate!=='function')throw new Error('USER activation bridge is unavailable.');
        const result=await activate(user.userId);
        state.centralVersion=Number(result.version||state.centralVersion+1);
      }else{
        const saveCentralUser=window.saveDowntimeCentralUserFromYardHub;
        if(typeof saveCentralUser!=='function')throw new Error('Central user mutation bridge is unavailable. Refresh and try again.');
        const result=await saveCentralUser({
          username:user.username,displayName:user.displayName||user.username,tier:user.legacyTier??null,enabled
        });
        state.centralVersion=Number(result.version||state.centralVersion+1);
      }
      await loadState();
      const persistedUser=state.users.find(item=>String(item.username).toLowerCase()===String(user.username).toLowerCase());
      if(!persistedUser||persistedUser.enabled!==enabled)throw new Error('GitHub accepted the account status change, but a fresh private-repository read did not confirm it. Status change is NOT confirmed.');
      setStatus('ACCOUNT '+(enabled?'RE-ENABLED.':'DISABLED.')+' Verified from the private GitHub repository. Existing sessions have been revoked.','ok');
    }catch(error){setStatus(error.message||'Unable to update account status.','error')}
    finally{setBusy(false)}
  }
  async function loadRootsState(){
    const dev1=rootAuthority()==='DEV1';
    const dev1Form=$('yardHubDev1AdminAssignment'),assignmentSection=$('yardHubRootsAssignment'),directorySection=$('yardHubRootsDirectory');
    const roleSection=$('yardHubRootRoleDefinitions'),roleHost=$('yardHubRootRoleDefinitionsList');
    if(roleSection)roleSection.hidden=true;
    if(roleHost)roleHost.replaceChildren();
    if(dev1){
      if(dev1Form)dev1Form.hidden=false;
      if(assignmentSection)assignmentSection.hidden=true;
      if(directorySection)directorySection.hidden=true;
      $('yardHubRootAssignments')?.replaceChildren();
      rootsState=null;
      return null;
    }
    if(!rootDev())throw new Error('The protected ROOTS directory is restricted to DEV.');
    if(dev1Form)dev1Form.hidden=true;
    if(assignmentSection)assignmentSection.hidden=false;
    if(directorySection)directorySection.hidden=false;
    const result=await callApi('roots-state');rootsState=result;
    if(roleSection)roleSection.hidden=!rootDev()||!Array.isArray(result.roleDefinitions);
    if(roleHost){
      roleHost.replaceChildren();
      (result.roleDefinitions||[]).forEach(role=>{
        const card=element('article','yard-hub-root-card');
        const identity=element('div','yard-hub-root-identity');
        identity.append(element('strong','',role.display_name||role.role_key),element('small','',role.description||'Protected ROOTED role definition'));
        const capabilities=role.capabilities||{};
        const rights=element('p','yard-hub-note',
          'Department authority: '+(capabilities.hasAutomaticDepartmentManage?'MANAGE':'NOT GRANTED')+
          ' · WORKSITE ROLE catalogue: '+(capabilities.canManageYardRoles?'MANAGE':'NOT GRANTED')+
          ' · Assign ADMIN: '+(capabilities.canAssignAdmin?'YES':'NO')+
          ' · ROOTS directory: '+(capabilities.canBrowseRoots?'YES':'DEV ONLY'));
        card.append(identity,rights);roleHost.appendChild(card);
      });
    }
    const select=$('yardHubRootUser'),previous=select.value;
    select.replaceChildren();
    const placeholder=element('option','','SELECT USER');placeholder.value='';select.appendChild(placeholder);
    (result.eligibleUsers||[]).forEach(user=>{
      const option=element('option','',user.displayName+' · '+user.username);option.value=user.userId+'|'+user.staffId;select.appendChild(option);
    });
    if([...select.options].some(option=>option.value===previous))select.value=previous;
    const host=$('yardHubRootAssignments');host.replaceChildren();
    const assignments=Array.isArray(result.assignments)?result.assignments:[];
    if(!assignments.length){host.appendChild(element('p','yard-hub-empty','No DEV1 or ADMIN identities are assigned.'));return result}
    assignments.forEach(item=>{
      const card=element('article','yard-hub-root-card');
      const identity=element('div','yard-hub-root-identity');
      identity.append(element('strong','',item.displayName),element('small','',item.username+' · '+item.rootsClass+' · '+item.status));
      card.appendChild(identity);
      const actions=element('div','yard-hub-root-actions');
      const classification=document.createElement('select');classification.setAttribute('aria-label','ROOTS classification for '+item.username);
      ['DEV1','ADMIN'].forEach(value=>{const option=element('option','',value);option.value=value;classification.appendChild(option)});
      classification.value=item.rootsClass;
      const active=item.status==='ACTIVE';
      if(active){
        const change=element('button','yard-hub-small-button','RECLASSIFY');change.type='button';
        change.disabled=saving||classification.value===item.rootsClass;
        classification.addEventListener('change',()=>{change.disabled=saving||classification.value===item.rootsClass});
        change.addEventListener('click',()=>manageRoot(item,'RECLASSIFY',classification.value));
        const revoke=element('button','yard-hub-small-button danger','REVOKE');revoke.type='button';revoke.disabled=saving;
        revoke.addEventListener('click',async()=>{if(await window.yardhubConfirm({title:'Revoke this authority?',body:'Revoke protected ROOTS authority for '+item.username+'? They will lose the ability to manage admins.',confirmLabel:'REVOKE AUTHORITY',danger:true}))manageRoot(item,'REVOKE',item.rootsClass)});
        actions.append(classification,change,revoke);
      }else{
        const restore=element('button','yard-hub-small-button','RESTORE');restore.type='button';restore.disabled=saving;
        restore.addEventListener('click',()=>manageRoot(item,'ASSIGN',classification.value));
        actions.append(classification,restore);
      }
      card.append(identity,actions);host.appendChild(card);
    });
    return result;
  }
  async function assignSelectedRoot(){
    const value=$('yardHubRootUser')?.value||'';
    const [userId,staffId]=value.split('|');
    if(!userId||!staffId){setStatus('Select an active canonical USER/STAFF identity.','error');return}
    await manageRoot({userId,staffId,version:null},'ASSIGN',$('yardHubRootClass').value);
  }
  async function manageRoot(item,lifecycleAction,rootsClass){
    if(!rootDev()||saving)return;
    setBusy(true);setStatus('UPDATING PROTECTED ROOTS…');
    try{
      await callApi('roots-manage',{userId:item.userId,staffId:item.staffId,lifecycleAction,rootsClass,version:item.version||undefined});
      const refreshedRoots=await loadRootsState();await loadState();
      const persisted=refreshedRoots?.assignments?.find(row=>String(row.userId||'').toLowerCase()===String(item.userId).toLowerCase());
      const confirmed=lifecycleAction==='REVOKE'
        ?Boolean(persisted&&persisted.status!=='ACTIVE')
        :Boolean(persisted&&persisted.status==='ACTIVE'&&persisted.rootsClass===rootsClass);
      if(!confirmed)throw new Error('GitHub accepted the ROOTS request, but a fresh private-repository read did not confirm the requested authority state. Change is NOT confirmed.');
      setStatus('PROTECTED ROOTS ASSIGNMENT VERIFIED FROM THE PRIVATE GITHUB REPOSITORY.','ok');
    }catch(error){setStatus(error.message||'ROOTS operation failed.','error')}
    finally{setBusy(false)}
  }
  async function assignAdminAsDev1(){
    if(rootAuthority()!=='DEV1'||saving)return;
    const userId=String($('yardHubDev1UserId')?.value||'').trim(),staffId=String($('yardHubDev1StaffId')?.value||'').trim();
    const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    if(!uuid.test(userId)||!uuid.test(staffId)||userId.toLowerCase()===staffId.toLowerCase()){
      setStatus('Enter a valid, distinct immutable USER ID and linked STAFF ID.','error');return;
    }
    setBusy(true);setStatus('ASSIGNING PROTECTED ADMIN…');
    try{
      await callApi('roots-manage',{userId,staffId,lifecycleAction:'ASSIGN',rootsClass:'ADMIN'});
      await loadState();
      const persisted=state.users.find(row=>String(row.userId||'').toLowerCase()===userId.toLowerCase());
      if(!persisted||persisted.rootsClass!=='ADMIN'||persisted.rootsStatus!=='ACTIVE')throw new Error('GitHub accepted the ADMIN ROOTS request, but a fresh private-repository read did not confirm the assignment. Change is NOT confirmed.');
      $('yardHubDev1UserId').value='';$('yardHubDev1StaffId').value='';
      setStatus('PROTECTED ADMIN ASSIGNMENT VERIFIED FROM THE PRIVATE GITHUB REPOSITORY.','ok');
    }catch(error){setStatus(error.message||'ADMIN assignment failed.','error')}
    finally{setBusy(false)}
  }
  function yardRoleLevel(row){
    const v=row?.can_view===true,e=row?.can_enter===true,d=row?.can_edit===true,m=row?.can_manage===true;
    if(!v&&!e&&!d&&!m)return 'OFF';
    if(v&&!e&&!d&&!m)return 'READ ONLY';
    if(v&&e&&!d&&!m)return 'INPUT';
    if(v&&e&&d&&!m)return 'EDIT';
    if(v&&e&&d&&m)return 'MANAGE';
    return 'INVALID · REVIEW';
  }
  function applyYardRoleLevel(row,level){
    const flags={
      'OFF':{can_view:false,can_enter:false,can_edit:false,can_manage:false},
      'READ ONLY':{can_view:true,can_enter:false,can_edit:false,can_manage:false},
      'INPUT':{can_view:true,can_enter:true,can_edit:false,can_manage:false},
      'EDIT':{can_view:true,can_enter:true,can_edit:true,can_manage:false},
      'MANAGE':{can_view:true,can_enter:true,can_edit:true,can_manage:true}
    }[level];
    if(!flags)throw new Error('Select one valid WORKSITE ROLE access level.');
    Object.assign(row,flags);
  }
  // Departments, in tile order (sortOrder from the server). Only the ten
  // access departments hold a matrix row; a user-created department is
  // grouping-only, so it appears here as a tile and nowhere in the matrix.
  function sortedDepartments(){
    const list=Array.isArray(state?.departments)?[...state.departments]:[];
    list.sort((a,b)=>(Number(a.sortOrder||0)-Number(b.sortOrder||0))||String(a.name||'').localeCompare(String(b.name||'')));
    return list;
  }
  function departmentDetailTitle(){
    if(openDepartmentId==='UNASSIGNED')return 'UNASSIGNED ROLES';
    const department=sortedDepartments().find(item=>item.id===openDepartmentId);
    return department?String(department.name||'DEPARTMENT').toUpperCase():'DEPARTMENT';
  }
  function openDepartmentDetail(departmentId){
    openDepartmentId=departmentId;
    openSettingsView('department');
  }
  function renderDepartmentTiles(){
    const host=$('yardHubRoleCards');if(!host||!state)return;
    host.replaceChildren();
    // Round 4: Bulletin, Skips and Booking have no tile — they are
    // universal menu areas, not organisational groups. Their records are
    // kept (matrix rows, resolver catalogue and seed untouched); roles
    // homed to one of them render under UNASSIGNED below.
    const departments=tileDepartments();
    if(!departments.length){
      host.appendChild(element('p','yard-hub-empty',state.departmentsSeedError||'Departments are not set up yet. Open DEPARTMENTS again to retry — they are created automatically.'));
      return;
    }
    departments.forEach(department=>{
      const card=element('article','yard-hub-role-card yard-hub-department-card');
      const head=element('header','yard-hub-role-card-head');
      const identity=element('div','');
      identity.append(element('strong','',department.name),element('small','',department.description||'No description'));
      head.appendChild(identity);
      if(department.builtIn)head.appendChild(element('span','yard-hub-role-status','BUILT-IN'));
      card.appendChild(head);
      const roles=Number(department.roleCount||0),users=Number(department.userCount||0);
      card.appendChild(element('p','',roles+' Worksite Role'+(roles===1?'':'s')+' · '+users+' user'+(users===1?'':'s')+' assigned.'));
      if(department.module)card.appendChild(element('p','','Connects to '+department.module+'.'));
      const actions=element('div','yard-hub-role-actions');
      const open=element('button','yard-hub-secondary','OPEN DEPARTMENT');open.type='button';open.disabled=saving;
      open.addEventListener('click',()=>openDepartmentDetail(department.id));
      actions.appendChild(open);card.appendChild(actions);host.appendChild(card);
    });
    // Roles with no home department live under UNASSIGNED until an admin moves them.
    const unassignedCount=Number(state.unassignedRoleCount||0);
    if(unassignedCount>0){
      const card=element('article','yard-hub-role-card yard-hub-department-card');
      const head=element('header','yard-hub-role-card-head');
      const identity=element('div','');
      identity.append(element('strong','','UNASSIGNED'),element('small','','Roles with no department yet. Move each role into a department from its editor.'));
      head.appendChild(identity);
      card.appendChild(head);
      card.appendChild(element('p','',unassignedCount+' Worksite Role'+(unassignedCount===1?'':'s')+'.'));
      const actions=element('div','yard-hub-role-actions');
      const open=element('button','yard-hub-secondary','OPEN DEPARTMENT');open.type='button';open.disabled=saving;
      open.addEventListener('click',()=>openDepartmentDetail('UNASSIGNED'));
      actions.appendChild(open);card.appendChild(actions);host.appendChild(card);
    }
  }
  function renderDepartmentDetail(){
    const host=$('yardHubDepartmentRoleCards');if(!host||!state)return;
    const detailTitle=$('yardHubDepartmentTitle'),detailDesc=$('yardHubDepartmentDescription');
    const department=openDepartmentId==='UNASSIGNED'?null:sortedDepartments().find(item=>item.id===openDepartmentId);
    if(openDepartmentId&&openDepartmentId!=='UNASSIGNED'&&!department){
      if(detailTitle)detailTitle.textContent='DEPARTMENT NOT FOUND';
      if(detailDesc)detailDesc.textContent='This department no longer exists. Go back to DEPARTMENTS.';
      host.replaceChildren();return;
    }
    if(detailTitle)detailTitle.textContent=openDepartmentId==='UNASSIGNED'?'UNASSIGNED ROLES':(department?.name||'DEPARTMENT');
    if(detailDesc)detailDesc.textContent=openDepartmentId==='UNASSIGNED'?'Worksite Roles with no home department yet. Move each role into a department from its editor.':(department?.description||'');
    const editBtn=$('yardHubDepartmentEdit'),removeBtn=$('yardHubDepartmentRemove'),addRole=$('yardHubRoleAdd');
    if(editBtn){editBtn.hidden=!isProtectedRoot()||!department;editBtn.onclick=()=>openDepartmentModal(department)}
    if(removeBtn){removeBtn.hidden=!isProtectedRoot()||!department||department.builtIn===true;removeBtn.onclick=()=>removeDepartment(department)}
    if(addRole){addRole.hidden=!isProtectedRoot();addRole.onclick=()=>openYardRoleModal(null,openDepartmentId==='UNASSIGNED'?null:openDepartmentId)}
    host.replaceChildren();
    if(!isProtectedRoot()){
      host.appendChild(element('p','yard-hub-empty','Worksite Role details are only visible to DEV, DEV1 and ADMIN.'));
      return;
    }
    renderYardRoleCards(openDepartmentId);
  }
  // Roles inside one department (or UNASSIGNED, or every role when no
  // department is given). UNASSIGNED holds roles with no home department
  // AND roles homed to Bulletin, Skips or Booking (round 4: no tile).
  function renderYardRoleCards(departmentId){
    const host=$('yardHubDepartmentRoleCards');if(!host||!state)return;
    host.replaceChildren();
    const catalogue=(Array.isArray(state.roleCatalogue)?state.roleCatalogue:[]).filter(role=>departmentId==='UNASSIGNED'?roleIsUnassigned(role):departmentId?String(role.homeDepartmentId||'')===String(departmentId):true);
    if(!catalogue.length){host.appendChild(element('p','yard-hub-empty',departmentId?'No Worksite Roles in this department yet. Create the first role and configure its department permission matrix.':'No WORKSITE ROLES have been created. Create the first role and configure its department permission matrix.'));return}
    catalogue.forEach(role=>{
      const card=element('article','yard-hub-role-card');
      const head=element('header','yard-hub-role-card-head');
      const identity=element('div','');
      identity.append(element('strong','',role.name),element('small','',role.description||'No description'));
      head.appendChild(identity);
      head.appendChild(element('span','yard-hub-role-status',role.status+(role.status==='ACTIVE'?'':' · CANNOT BE ASSIGNED')));
      card.appendChild(head);
      const permissions=Array.isArray(role.permissions)?role.permissions:[];
      const canOpen=[],noAccess=[];
      permissions.forEach(row=>{const level=yardRoleLevel(row),name=yardMenuAreaSummary(row.department);if(level==='OFF')noAccess.push(name);else canOpen.push(name+' – '+(yardLevelWords[level]||level))});
      const summary=permissions.length?(canOpen.length?'Can open: '+canOpen.join(' · ')+'.':'Cannot open anything yet.')+(noAccess.length?' No access: '+noAccess.join(', ')+'.':''):'';
      card.appendChild(element('p','',summary||'No permissions configured'));
      // Audit fix R5: assignees are counted from the user directory
      // (settings-state returns each user's yardRoleId; the assignment table
      // itself is not returned to the client).
      const assigneeCount=(state.users||[]).filter(item=>String(item.yardRoleId||'')===String(role.id)).length;
      card.appendChild(element('p','','Assigned to '+assigneeCount+' user'+(assigneeCount===1?'':'s')+'.'));
      // Audit fix R8: an INVALID matrix resolves nowhere — say so on the card.
      const invalidRows=permissions.filter(row=>yardRoleLevel(row).startsWith('INVALID'));
      if(invalidRows.length){
        card.appendChild(element('p','yard-hub-role-warning','This role cannot be resolved — '+invalidRows.map(row=>yardMenuAreaSummary(row.department)+' permissions must map to OFF, READ ONLY, INPUT, EDIT or MANAGE').join('; ')+'. Users assigned to it cannot sign in to modules. Re-save it to repair.'));
      }
      // Audit fix E: flag a stored role that differs from the current preset.
      const presetDiffs=yardRolePresetDifferences(role);
      if(presetDiffs.length){
        card.appendChild(element('p','yard-hub-note','Preset updated — this role differs from the current '+role.name+' preset ('+presetDiffs.join('; ')+'). Re-save to update. Stored roles are never changed automatically.'));
      }
      const actions=element('div','yard-hub-role-actions');
      const edit=element('button','yard-hub-secondary','EDIT ROLE');edit.type='button';edit.disabled=!isProtectedRoot()||saving;
      edit.addEventListener('click',()=>openYardRoleModal(role));
      actions.appendChild(edit);card.appendChild(actions);host.appendChild(card);
    });
  }
  function setDepartmentModalError(message){
    const node=$('yardHubDepartmentError');if(!node)return;
    node.textContent=message||'';node.hidden=!message;
  }
  function openDepartmentModal(department=null){
    if(!isProtectedRoot()||saving)return;
    editingDepartmentId=department?.id||null;editingDepartmentVersion=Number(department?.version||0);editingDepartmentStatus=department?.status||'ACTIVE';
    $('yardHubDepartmentName').value=department?.name||'';
    $('yardHubDepartmentDescription').value=department?.description||'';
    $('yardHubDepartmentCode').textContent=department?('CODE · '+department.code+' — codes never change.'):'The code is set from the name when the department is created, and never changes afterwards.';
    $('yardHubDepartmentBuiltIn').hidden=!department?.builtIn;
    $('yardHubDepartmentModalTitle').textContent=department?'EDIT DEPARTMENT':'ADD DEPARTMENT';
    departmentOriginal=JSON.stringify({name:department?.name||'',description:department?.description||''});
    $('yardHubDepartmentSave').disabled=false;
    setDepartmentModalError('');
    $('yardHubDepartmentModal').hidden=false;settingsModalHistoryPush();
    $('yardHubDepartmentName').focus();
  }
  async function closeDepartmentModal(){
    const modal=$('yardHubDepartmentModal');if(!modal||modal.hidden)return;
    const current=JSON.stringify({name:$('yardHubDepartmentName').value.trim(),description:$('yardHubDepartmentDescription').value.trim()});
    if(current!==departmentOriginal&&!(await window.yardhubConfirm({title:'Discard unsaved department changes?',body:'You changed this department but did not save. Leave without saving?',confirmLabel:'DISCARD CHANGES',danger:true})))return;
    modal.hidden=true;editingDepartmentId=null;editingDepartmentVersion=0;editingDepartmentStatus='ACTIVE';departmentOriginal=null;settingsModalHistoryBack();
  }
  async function saveDepartment(event){
    event?.preventDefault();
    if(saving||!isProtectedRoot())return;
    const name=String($('yardHubDepartmentName').value||'').trim(),description=String($('yardHubDepartmentDescription').value||'').trim();
    if(!name||name.length>80||description.length>500){setDepartmentModalError('Enter a department name of up to 80 characters and a description of up to 500 characters.');setStatus('Enter a department name of up to 80 characters and a description of up to 500 characters.','error');return}
    setBusy(true);setStatus('SAVING DEPARTMENT…');
    try{
      const saved=await callApi('department-save',{departmentId:editingDepartmentId||undefined,version:editingDepartmentVersion,name,description,status:editingDepartmentStatus});
      await loadState();
      const persisted=(state.departments||[]).find(item=>String(item.id)===String(saved?.department?.id));
      if(!persisted||persisted.name!==name||persisted.description!==description){
        throw new Error('GitHub accepted the department request, but a fresh private-repository read did not confirm the saved department. Department is NOT confirmed as saved.');
      }
      settingsModalHistoryBack();$('yardHubDepartmentModal').hidden=true;editingDepartmentId=null;editingDepartmentVersion=0;editingDepartmentStatus='ACTIVE';departmentOriginal=null;
      setStatus('DEPARTMENT SAVED AND VERIFIED FROM THE PRIVATE GITHUB REPOSITORY.','ok');
    }catch(error){
      setDepartmentModalError(error.message||'Unable to save department.');
      setStatus(error.message||'Unable to save department.','error');
      if(error.status===409||String(error.message||'').includes('did not confirm')){
        try{await loadState()}catch{}
      }
    }finally{setBusy(false)}
  }
  async function removeDepartment(department){
    if(saving||!isProtectedRoot()||!department||department.builtIn===true)return;
    const confirmed=await window.yardhubTypedConfirm({title:'Remove this department?',body:'Remove '+department.name+'? This cannot be undone. Removal is only possible when no Worksite Role lives in this department — move those roles first.',expected:department.name,confirmLabel:'REMOVE DEPARTMENT',danger:true});
    if(!confirmed)return;
    setBusy(true);setStatus('REMOVING '+department.name+'…');
    try{
      await callApi('department-remove',{departmentId:department.id});
      openDepartmentId=null;
      await loadState();
      openSettingsView('departments');
      setStatus('DEPARTMENT '+department.name+' REMOVED.','ok');
    }catch(error){
      setStatus(error.message||'Unable to remove department.','error');
    }finally{setBusy(false)}
  }
  // Role editor rows (round 4): labelled by MENU AREA (hub tile), with the
  // stored department code shown small as the source. "Department" is used
  // only for the organisational group (the home-department dropdown above).
  // The Drivers row is the Drivers department's vehicle access; SCFL has
  // no menu area; DAILY has no row. Stored codes and levels unchanged.
  // DEPARTMENTS round 4: ROOTS-only repair step. Gives a home to any role
  // with none, re-homes roles stuck under Bulletin/Skips/Booking, and
  // renames a stored "Driver" role to "Machine Operator/Driver" in place.
  // Idempotent — running it twice changes nothing the second time.
  async function repairDepartmentHomes(){
    if(saving||!isProtectedRoot())return;
    setBusy(true);setStatus('REPAIRING WORKSITE ROLE HOME DEPARTMENTS…');
    try{
      const result=await callApi('department-repair-homes');
      await loadState();
      const repaired=Number(result?.repaired||0),renamed=Array.isArray(result?.renamed)?result.renamed.length:0;
      setStatus(repaired||renamed
        ?'ROLE HOMES REPAIRED: '+repaired+' role'+(repaired===1?'':'s')+' given a home department'+(renamed?' · '+renamed+' stored Driver role renamed to Machine Operator/Driver':'')+'. Verified from the private GitHub repository.'
        :'ROLE HOMES ALREADY CORRECT: every Worksite Role already has a home department.','ok');
    }catch(error){
      setStatus(error.message||'Unable to repair Worksite Role home departments.','error');
    }finally{setBusy(false)}
  }
  function renderYardRolePermissionControls(){
    const host=$('yardHubRolePermissions');if(!host)return;
    host.replaceChildren();
    yardDepartments.forEach(department=>{
      const current=workingYardRolePermissions.find(row=>row.department===department)||{department,can_view:false,can_enter:false,can_edit:false,can_manage:false};
      const row=element('div','yard-hub-role-permission-row');
      const title=element('strong','',yardMenuAreaLabel(department));
      title.appendChild(element('small','yard-hub-role-department-code','Stored department: '+department));
      row.appendChild(title);
      const label=element('label','yard-hub-role-level');
      const select=document.createElement('select');
      select.setAttribute('aria-label',yardMenuAreaLabel(department)+' ('+department+') WORKSITE ROLE access level');
      yardPermissionLevels.forEach(level=>{const option=element('option','',level);option.value=level;select.appendChild(option)});
      const level=yardRoleLevel(current);
      if(level.startsWith('INVALID')){
        const invalid=element('option','',level);invalid.value='INVALID';invalid.disabled=true;select.insertBefore(invalid,select.firstChild);select.value='INVALID';
      }else select.value=level;
      select.addEventListener('change',()=>{
        const target=workingYardRolePermissions.find(item=>item.department===department);
        if(target)applyYardRoleLevel(target,select.value);
      });
      const explainer=element('p','yardhub-role-explainer','');
      const explain=()=>{const v=select.value;explainer.textContent=v==='OFF'?window.YARDHUB_WORDING.ROLE_OFF:v==='READ ONLY'?window.YARDHUB_WORDING.ROLE_READ:v==='INPUT'?window.YARDHUB_WORDING.ROLE_INPUT:v==='EDIT'?window.YARDHUB_WORDING.ROLE_EDIT:v==='MANAGE'?window.YARDHUB_WORDING.ROLE_MANAGE:''};
      select.addEventListener('change',explain);explain();
      label.appendChild(select);row.appendChild(label);row.appendChild(explainer);
      host.appendChild(row);
    });
  }
  // Audit fix R6: notes shown inside the role modal — when the Bulletin
  // INPUT default was applied (no Bulletin row stored), and when the role is
  // (or was) named "Main Operator", which always carries SCPL MANAGE.
  function renderRoleModalNotes(){
    const node=$('yardHubRoleNotes');if(!node)return;
    const notes=[];
    if(editingYardRoleBulletinDefaulted)notes.push('Bulletin Board: no Bulletin row was stored for this role, so it resolves to INPUT (view and add). Change it below to store an explicit level.');
    const currentName=String($('yardHubRoleName')?.value||'').trim().toLowerCase();
    let originalName='';
    try{originalName=String(JSON.parse(yardRoleOriginal||'{}').name||'').trim().toLowerCase()}catch{}
    if(currentName==='main operator'||originalName==='main operator')notes.push('This role is named “Main Operator”: it always carries SCPL MANAGE, whatever the stored SCPL row says.');
    node.textContent=notes.join(' ');
    node.hidden=!notes.length;
  }
  function setRoleModalError(message){
    const node=$('yardHubRoleError');if(!node)return;
    node.textContent=message||'';node.hidden=!message;
  }
  // Audit fix R3: after a 409 (or a read-back mismatch), re-read the stored
  // role from the fresh catalogue into the open modal — version, fields and
  // matrix — so a retry saves against the latest version instead of 409ing
  // again. Returns false when the role is no longer in the catalogue.
  function refreshEditingRoleFromCatalogue(){
    if(!editingYardRoleId)return false;
    const stored=(state?.roleCatalogue||[]).find(role=>String(role.id)===String(editingYardRoleId));
    if(!stored)return false;
    editingYardRoleVersion=Number(stored.version||0);
    $('yardHubRoleName').value=stored.name||'';
    $('yardHubRoleDescription').value=stored.description||'';
    $('yardHubRoleStatus').value=stored.status||'DRAFT';
    populateRoleHomeDepartments(stored.homeDepartmentId||'');
    workingYardRolePermissions=permissionsForRoleModal(stored);
    yardRoleOriginal=JSON.stringify({name:stored.name||'',description:stored.description||'',status:stored.status||'DRAFT',homeDepartmentId:stored.homeDepartmentId||null,permissions:workingYardRolePermissions});
    renderYardRolePermissionControls();
    renderRoleModalNotes();
    return true;
  }
  // The home-department dropdown in the role editor: UNASSIGNED, then one
  // option per department tile, in tile order. Bulletin, Skips and Booking
  // have no tile, so they are not offered as a new home — but a role already
  // homed to one of them keeps its current home as an option, so opening
  // the editor never silently moves it. Moving a role between departments
  // changes only where it is listed — never its matrix.
  function populateRoleHomeDepartments(selectedId){
    const select=$('yardHubRoleHomeDepartment');if(!select)return;
    select.replaceChildren();
    const unassigned=element('option','','UNASSIGNED — no department yet');unassigned.value='';select.appendChild(unassigned);
    const options=tileDepartments();
    const currentHome=selectedId?departmentById(selectedId):null;
    if(currentHome&&noTileDepartmentCodes.includes(String(currentHome.code||'')))options.push(currentHome);
    options.forEach(department=>{const option=element('option','',department.name+(noTileDepartmentCodes.includes(String(department.code||''))?' — no tile':''));option.value=department.id;select.appendChild(option)});
    select.value=options.some(department=>department.id===selectedId)?selectedId:'';
  }
  // Shared by openYardRoleModal and refreshEditingRoleFromCatalogue: build
  // the ten-row working matrix, defaulting a missing Bulletin row to INPUT
  // (the resolver default) and remembering that the default was applied.
  // A missing Skips, Booking, Vehicles or Drivers row defaults to OFF — no
  // default flags are applied for those rows.
  function permissionsForRoleModal(role){
    editingYardRoleBulletinDefaulted=!role||!(role.permissions||[]).some(item=>item.department==='Bulletin');
    return yardDepartments.map(department=>{
      const row=(role?.permissions||[]).find(item=>item.department===department);
      const bulletinDefault=!row&&department==='Bulletin';
      return {department,can_view:bulletinDefault||row?.can_view===true,can_enter:bulletinDefault||row?.can_enter===true,can_edit:row?.can_edit===true,can_manage:row?.can_manage===true};
    });
  }
  function openYardRoleModal(role=null,defaultHomeDepartmentId=null){
    if(!isProtectedRoot()||saving)return;
    editingYardRoleId=role?.id||null;editingYardRoleVersion=Number(role?.version||0);
    $('yardHubRoleName').value=role?.name||'';
    $('yardHubRoleDescription').value=role?.description||'';
    $('yardHubRoleStatus').value=role?.status||'DRAFT';
    populateRoleHomeDepartments(role?.homeDepartmentId||defaultHomeDepartmentId||'');
    workingYardRolePermissions=permissionsForRoleModal(role);
    yardRoleOriginal=JSON.stringify({name:role?.name||'',description:role?.description||'',status:role?.status||'DRAFT',homeDepartmentId:role?.homeDepartmentId||defaultHomeDepartmentId||null,permissions:workingYardRolePermissions});
    $('yardHubRoleModalTitle').textContent=role?'EDIT WORKSITE ROLE':'CREATE WORKSITE ROLE';
    $('yardHubRoleSave').disabled=false;
    setRoleModalError('');
    renderYardRolePermissionControls();
    renderRoleModalNotes();
    $('yardHubRoleModal').hidden=false;settingsModalHistoryPush();
    $('yardHubRoleName').focus();
  }
  async function closeYardRoleModal(){
    const modal=$('yardHubRoleModal');if(!modal||modal.hidden)return;
    const current=JSON.stringify({name:$('yardHubRoleName').value.trim(),description:$('yardHubRoleDescription').value.trim(),status:$('yardHubRoleStatus').value,homeDepartmentId:$('yardHubRoleHomeDepartment').value||null,permissions:workingYardRolePermissions});
    if(current!==yardRoleOriginal&&!(await window.yardhubConfirm({title:'Discard unsaved role changes?',body:'You changed this worksite role but did not save. Leave without saving?',confirmLabel:'DISCARD CHANGES',danger:true})))return;
    modal.hidden=true;editingYardRoleId=null;editingYardRoleVersion=0;workingYardRolePermissions=[];yardRoleOriginal=null;settingsModalHistoryBack();
  }
  async function saveYardRole(event){
    event?.preventDefault();
    if(saving||!isProtectedRoot())return;
    const name=String($('yardHubRoleName').value||'').trim(),description=String($('yardHubRoleDescription').value||'').trim(),status=String($('yardHubRoleStatus').value||'DRAFT');
    const homeDepartmentId=$('yardHubRoleHomeDepartment').value||null;
    if(!name||name.length>80||description.length>500){setRoleModalError('Enter a valid WORKSITE ROLE name and description.');setStatus('Enter a valid WORKSITE ROLE name and description.','error');return}
    if(workingYardRolePermissions.length!==10||yardDepartments.some(department=>!workingYardRolePermissions.some(row=>row.department===department))){setRoleModalError('All ten menu areas require a permission record.');setStatus('All ten menu areas require a permission record.','error');return}
    if(workingYardRolePermissions.some(row=>yardRoleLevel(row).startsWith('INVALID'))){setRoleModalError('Choose one valid OFF, READ ONLY, INPUT, EDIT or MANAGE level for every department.');setStatus('Choose one valid OFF, READ ONLY, INPUT, EDIT or MANAGE level for every department.','error');return}
    if(editingYardRoleId){
      const storedRole=(state?.roleCatalogue||[]).find(role=>String(role.id)===String(editingYardRoleId));
      const assignees=(state?.users||[]).filter(item=>String(item.yardRoleId||'')===String(editingYardRoleId)).length;
      const normalise=rows=>rows.map(row=>({department:row.department,can_view:row.can_view===true,can_enter:row.can_enter===true,can_edit:row.can_edit===true,can_manage:row.can_manage===true})).sort((a,b)=>a.department.localeCompare(b.department));
      const matrixChanged=!storedRole||JSON.stringify(normalise(storedRole.permissions||[]))!==JSON.stringify(normalise(workingYardRolePermissions));
      if(assignees>0&&(status!=='ACTIVE'||matrixChanged)){
        const consequence=status!=='ACTIVE'
          ?'A '+status+' role cannot be resolved, so those users will not be able to sign in to modules until the role is ACTIVE again (or they are reassigned).'
          :'The changed matrix changes what those users can open.';
        if(!(await window.yardhubConfirm({title:'Save this role anyway?',body:'This role is given to '+assignees+' user'+(assignees===1?'':'s')+'. '+consequence,confirmLabel:'SAVE ROLE ANYWAY',danger:true})))return;
      }
    }
    setBusy(true);setStatus('SAVING WORKSITE ROLE…');
    try{
      const saved=await callApi('yard-role-save',{roleId:editingYardRoleId||undefined,version:editingYardRoleVersion,name,description,status,homeDepartmentId,permissions:workingYardRolePermissions});
      await loadState();
      const persistedRole=state.roleCatalogue.find(role=>String(role.id)===String(saved?.role?.id));
      const normalisePermissions=rows=>rows.map(row=>({department:row.department,can_view:row.can_view===true||row.view===true,can_enter:row.can_enter===true||row.enter===true,can_edit:row.can_edit===true||row.edit===true,can_manage:row.can_manage===true||row.manage===true})).sort((a,b)=>a.department.localeCompare(b.department));
      if(!persistedRole||persistedRole.name!==name||persistedRole.description!==description||persistedRole.status!==status||String(persistedRole.homeDepartmentId||'')!==String(homeDepartmentId||'')||
        JSON.stringify(normalisePermissions(persistedRole.permissions||[]))!==JSON.stringify(normalisePermissions(workingYardRolePermissions))){
        throw new Error('GitHub accepted the WORKSITE ROLE request, but a fresh private-repository read did not confirm the saved role and permission matrix. WORKSITE ROLE is NOT confirmed as saved.');
      }
      settingsModalHistoryBack();$('yardHubRoleModal').hidden=true;editingYardRoleId=null;editingYardRoleVersion=0;workingYardRolePermissions=[];yardRoleOriginal=null;
      setStatus('WORKSITE ROLE AND ACCESS PER MENU AREA VERIFIED FROM THE PRIVATE GITHUB REPOSITORY.','ok');
    }catch(error){
      setRoleModalError(error.message||'Unable to save WORKSITE ROLE.');
      setStatus(error.message||'Unable to save WORKSITE ROLE.','error');
      if(error.status===409||String(error.message||'').includes('did not confirm')){
        try{
          await loadState();
          if(refreshEditingRoleFromCatalogue())setRoleModalError('This role changed elsewhere. The editor now shows the latest saved version — review it, then save again.');
          else setRoleModalError('This role changed elsewhere and is no longer in the catalogue. Close the editor and reopen it to edit the current roles.');
        }catch{}
      }
    }finally{setBusy(false)}
  }
  function renderTierCards(){
    const host=$('yardHubTierCards');if(!host||!workingPayload)return;
    host.replaceChildren();
    allRoles().forEach(role=>{
      // Legacy tiers are retired (audit R2): the editor is read-only.
      // canEditRole is kept for reference but no longer grants editing here.
      const editable=false;
      const card=element('article','yard-hub-tier-card locked');
      const heading=element('header','yard-hub-tier-card-head');
      heading.append(element('strong','',roleLabels[role]||role),element('small','',role==='OWNER'?'Root DEV account':role==='DEVACC'?'Root-equivalent account':role==='ADMIN'?'WS PILOT administrator':roles.includes(role)?'Operational account tier':'Custom WS PILOT tier'));
      card.appendChild(heading);
      const table=element('div','yard-hub-permission-table');
      const downtime=element('div','yard-hub-permission-row external');
      downtime.append(element('strong','','DOWNTIME'),element('span','yard-hub-external-tag','MANAGED SEPARATELY IN DOWNTIME · ACCESS & RIGHTS'));
      table.appendChild(downtime);
      sections.forEach(section=>{
        const current=workingPayload.tiers?.[role]?.[section.key]||'NONE';
        const row=element('div','yard-hub-permission-row');
        row.appendChild(element('strong','',section.label));
        const controls=element('div','yard-hub-checks');
        ['READ','INPUT','EDIT'].forEach(mode=>{
          const label=element('label','yard-hub-check-option '+mode.toLowerCase());
          const box=document.createElement('input');box.type='checkbox';box.checked=current===mode;box.disabled=!editable;box.dataset.hubTier=role;box.dataset.hubSection=section.key;box.dataset.hubMode=mode;
          box.addEventListener('change',()=>{
            if(!editable)return;
            workingPayload.tiers[role][section.key]=box.checked?mode:(workingPayload.tiers[role][section.key]===mode?'NONE':workingPayload.tiers[role][section.key]);
            renderTierCards();updateTierSaveState();
          });
          label.append(box,element('span','',mode));controls.appendChild(label);
        });
        row.appendChild(controls);table.appendChild(row);
      });
      card.appendChild(element('div','yard-hub-tier-lock-note','Retired tier · kept only for older accounts. Configure access in DEPARTMENTS.'));
      card.appendChild(table);host.appendChild(card);
    });
  }
  async function addCustomTier(){
    if(!isRootAdmin()||!workingPayload)return;
    const raw=await window.yardhubPrompt({title:'New custom WS PILOT tier',body:'Use 2–24 letters, numbers or underscores.',inputLabel:'TIER NAME',confirmLabel:'ADD TIER'});
    if(raw===null)return;
    const name=raw.trim().toUpperCase().replace(/[ -]+/g,'_');
    if(!/^[A-Z][A-Z0-9_]{1,23}$/.test(name)||roles.includes(name)){setStatus('Tier name invalid or reserved.','error');return}
    if(allRoles().includes(name)){setStatus('That custom tier already exists.','error');return}
    workingPayload.customTiers=[...(workingPayload.customTiers||[]),name];
    workingPayload.tiers[name]={floor:'NONE',checkSheets:'NONE',repairMaintenance:'NONE',repairMaintenanceMachinery:'NONE'};
    renderTierCards();updateTierSaveState();setStatus('CUSTOM TIER ADDED. SAVE PERMISSIONS TO PUBLISH IT.','ok');
  }
  async function deleteTier(role){
    if(!isRootAdmin()||['OWNER','DEVACC'].includes(role)||!allRoles().includes(role))return;
    const assigned=Object.entries(state?.userTiers||{}).filter(([,tier])=>String(tier).toUpperCase()===role).length;
    if(assigned){setStatus('REASSIGN '+assigned+' USER(S) BEFORE DELETING '+role+'.','error');return}
    if(!(await window.yardhubConfirm({title:'Delete this tier?',body:'Delete '+role+' tier? Its permission profile will be removed when you save.',confirmLabel:'DELETE TIER',danger:true})))return;
    if(roles.includes(role))workingPayload.retiredTiers=[...(workingPayload.retiredTiers||[]),role];
    else workingPayload.customTiers=(workingPayload.customTiers||[]).filter(name=>name!==role);
    delete workingPayload.tiers[role];
    renderTierCards();updateTierSaveState();setStatus(role+' TIER REMOVED. SAVE PERMISSIONS TO CONFIRM DELETION.','ok');
  }
  function updateTierSaveState(){
    const button=$('yardHubTierSave');
    if(button)button.disabled=saving||!hasUnsavedTierChanges();
  }
  async function saveTierSettings(){
    // Legacy tiers are retired (audit R2): refuse here instead of sending a
    // save the server answers with 410. Tier data itself is not deleted.
    setStatus('Legacy WS PILOT tiers are retired. Configure access in DEPARTMENTS.','error');return;
    if(saving||!state||!hasUnsavedTierChanges())return;
    setBusy(true);setStatus('SAVING WS PILOT PERMISSIONS…');
    try{
      const expectedPayload=JSON.parse(JSON.stringify(workingPayload));
      const result=await callApi('save-tier-settings',{version:state.permissionVersion,payload:expectedPayload});
      await loadState();
      const tierValuesMatch=Object.entries(expectedPayload.tiers||{}).every(([tier,permissions])=>
        Object.entries(permissions||{}).every(([section,level])=>state.tierPermissions?.tiers?.[tier]?.[section]===level));
      if(Number(state.permissionVersion)!==Number(result.version)||!tierValuesMatch){
        throw new Error('GitHub accepted the permissions request, but a fresh private-repository read did not confirm the saved tier permissions and version. Settings are NOT confirmed as saved.');
      }
      setStatus('WS PILOT TIER PERMISSIONS VERIFIED FROM THE PRIVATE GITHUB REPOSITORY.','ok');
    }catch(error){
      setStatus(error.message||'Unable to save WS PILOT permissions.','error');
      if(error.status===409){try{await loadState()}catch{}}
    }finally{setBusy(false);updateTierSaveState()}
  }
  async function executeIdentityReset(){
    if(saving||!rootDev())return;
    const currentDevPin=String($('yardHubResetCurrentDevPin')?.value||'');
    const confirmation=String($('yardHubResetConfirmation')?.value||'').trim();
    if(!/^[0-9]{4,8}$/.test(currentDevPin)){
      setStatus('Enter the current 4–8 digit DEV PIN to verify the retained root account.','error');return;
    }
    if(confirmation!=='KEEP DEV - CLEAR USERS STAFF PHOTOS'){
      setStatus('Type KEEP DEV - CLEAR USERS STAFF PHOTOS exactly to confirm.','error');return;
    }
    if(!(await window.yardhubConfirm({title:'Wipe every user and staff record?',body:'This removes every USER except DEV, every STAFF profile and roster entry, every STAFF photo, and all GitHub STAFF original photos. DEV keeps the same ID, PIN and session. DEV1 and ADMIN stay as role names only. Work records, worksite roles and department permissions stay.',confirmLabel:'YES — WIPE EVERYTHING',cancelLabel:'CANCEL — DO NOTHING',danger:true})))return;
    setBusy(true);setStatus('VERIFYING DEV AND CLEARING USER / STAFF DATA…');
    try{
      if(!window.DowntimeCentral?.resetIdentities)throw new Error('Central identity reset action is unavailable. Refresh the application.');
      const result=await window.DowntimeCentral.resetIdentities({confirmation,currentDevPin});
      await window.yardhubAlert('RESET COMPLETE. DEV identity kept: '+(result.devUserId||currentUser()?.userId||'verified')+'. Removed USER accounts: '+(result.removedUserCount??'verified')+'. Removed STAFF profiles: '+(result.removedStaffProfileCount??'verified')+'. Removed STAFF roster entries: '+(result.removedStaffRosterCount??'verified')+'. Deleted STAFF photo objects: '+(result.staffPhotoObjectsRemoved??'verified')+'. Deleted GitHub STAFF originals: '+(result.staffOriginalsDeleted??'verified')+'. DEV credentials and this session are unchanged. DEV1 and ADMIN stay as role names only.');
      window.location.reload();
    }catch(error){
      setStatus(error.message||'Identity reset failed. Verify the server response before retrying.','error');
    }finally{setBusy(false)}
  }
  function bind(){
    const button=$('yardHubSettingsBtn');
    if(button){button.hidden=true;button.addEventListener('click',openSettings)}
    $('yardHubSettingsBack')?.addEventListener('click',closeSettings);
    $('staffManagementBackBtn')?.addEventListener('click',returnToStaffManagementHome);
    window.openYardHubStaffManagement=openSettings;
    window.closeYardHubStaffManagement=closeStaffManagementWorkspace;
    $('yardHubSettingsUsers')?.addEventListener('click',()=>openSettingsView('users'));
    $('openStaffUserAccounts')?.addEventListener('click',()=>openStaffUserManagement());
    $('yardHubSettingsRoles')?.addEventListener('click',()=>openSettingsView('departments'));
    $('yardHubSettingsStaff')?.addEventListener('click',()=>{
      // Round 4: the STAFF directory is ROOTS-only from this tile — say so
      // in plain words instead of silently doing nothing.
      if(!['DEV','DEV1','ADMIN'].includes(rootAuthority())){setStatus('Only DEV, DEV1 or ADMIN can open the STAFF directory. Ask Jan.','error');return}
      setHomeVisible(false);
      if(typeof window.launchStaffWorkspace==='function')window.launchStaffWorkspace();
      else setStatus('STAFF directory workspace is unavailable.','error');
    });
    $('yardHubSettingsRoots')?.addEventListener('click',()=>openSettingsView('roots'));
    $('yardHubAccessRoots')?.addEventListener('click',()=>openSettingsView('roots'));
    $('yardHubIdentityResetExecute')?.addEventListener('click',executeIdentityReset);
    $('yardHubRootAssign')?.addEventListener('click',assignSelectedRoot);
    $('yardHubDev1AssignAdmin')?.addEventListener('click',assignAdminAsDev1);
    // CREATE WORKSITE ROLE lives in the department detail view and opens
    // with that department as the role's home; it is wired in
    // renderDepartmentDetail, not here.
    $('yardHubRoleName')?.addEventListener('input',renderRoleModalNotes);
    $('yardHubRoleCancel')?.addEventListener('click',closeYardRoleModal);
    $('yardHubRoleForm')?.addEventListener('submit',saveYardRole);
    $('yardHubRoleModal')?.addEventListener('click',event=>{if(event.target===$('yardHubRoleModal'))closeYardRoleModal()});
    $('yardHubDepartmentAdd')?.addEventListener('click',()=>openDepartmentModal());
    $('yardHubDepartmentRepair')?.addEventListener('click',repairDepartmentHomes);
    $('yardHubDepartmentCancel')?.addEventListener('click',closeDepartmentModal);
    $('yardHubDepartmentForm')?.addEventListener('submit',saveDepartment);
    $('yardHubDepartmentModal')?.addEventListener('click',event=>{if(event.target===$('yardHubDepartmentModal'))closeDepartmentModal()});
    document.querySelectorAll('[data-yard-settings-home]').forEach(node=>node.addEventListener('click',showSettingsHome));
    document.querySelectorAll('[data-yard-departments-list]').forEach(node=>node.addEventListener('click',()=>openSettingsView('departments')));
    $('yardHubUserAdd')?.addEventListener('click',()=>openUserModal());
    $('yardHubUserCancel')?.addEventListener('click',closeUserModal);
    $('yardHubUserRemoveCancel')?.addEventListener('click',closeRemoveUserModal);
    $('yardHubUserRemoveBack')?.addEventListener('click',closeRemoveUserModal);
    $('yardHubUserRemoveForm')?.addEventListener('submit',removeUser);
    $('yardHubUserRemoveConfirm')?.addEventListener('input',event=>{$('yardHubUserRemoveExecute').disabled=saving||!removingUser||event.target.value!==removingUser.username});
    $('yardHubUserRemoveModal')?.addEventListener('click',event=>{if(event.target===$('yardHubUserRemoveModal'))closeRemoveUserModal()});
    $('yardHubUserForm')?.addEventListener('submit',saveUser);
    $('yardHubStaffDepartment')?.addEventListener('change',syncStaffRoleOptions);
    $('yardHubUserStatus')?.addEventListener('click',()=>{
      const user=state?.users?.find(item=>item.username===editingUsername);
      if(user)setUserEnabled(user,user.enabled===false).then(()=>{yardUserOriginal=null;closeUserModal()});
    });
    $('yardHubTierSave')?.addEventListener('click',saveTierSettings);
    $('yardHubCustomTierAdd')?.addEventListener('click',addCustomTier);
    $('yardHubTierReset')?.addEventListener('click',async()=>{
      if(!state||!hasUnsavedTierChanges())return;
      if(!(await window.yardhubConfirm({title:'Discard unsaved permission changes?',body:'You changed WS PILOT permissions but did not save them. Throw the changes away?',confirmLabel:'DISCARD CHANGES',danger:true})))return;
      workingPayload=JSON.parse(JSON.stringify(state.tierPermissions));
      renderTierCards();updateTierSaveState();setStatus('');
    });
    $('yardHubUserModal')?.addEventListener('click',event=>{if(event.target===$('yardHubUserModal'))closeUserModal()});
    document.addEventListener('keydown',event=>{if(event.key==='Escape'&&!$('yardHubUserModal')?.hidden)closeUserModal();if(event.key==='Escape'&&!$('yardHubUserRemoveModal')?.hidden)closeRemoveUserModal();if(event.key==='Escape'&&!$('yardHubRoleModal')?.hidden)closeYardRoleModal();if(event.key==='Escape'&&!$('yardHubDepartmentModal')?.hidden)closeDepartmentModal()});
    window.addEventListener('yard-hub:shown',()=>configureButton().catch(()=>{}));
    window.addEventListener('yardhub:manual-refresh',event=>{const screen=$('yardHubSettingsScreen');if(screen&&!screen.hidden)event.detail?.waitUntil?.(loadState().then(()=>renderUsers()).catch(error=>setStatus(error.message||'Manual refresh failed.','error')))});
    if(window.YARDHUB_GITHUB_CONNECTED)configureButton().catch(()=>{});
  }
  if(window.YARDHUB_MODAL_CLOSERS)window.YARDHUB_MODAL_CLOSERS.push(()=>{const u=$('yardHubUserModal');if(u&&!u.hidden){u.hidden=true;editingUsername=null;yardUserOriginal=null;$('yardHubUserForm').reset();settingsModalHistoryPushed=false;return true}const r=$('yardHubUserRemoveModal');if(r&&!r.hidden){r.hidden=true;removingUser=null;settingsModalHistoryPushed=false;return true}const m=$('yardHubRoleModal');if(m&&!m.hidden){m.hidden=true;editingYardRoleId=null;editingYardRoleVersion=0;workingYardRolePermissions=[];yardRoleOriginal=null;settingsModalHistoryPushed=false;return true}const d=$('yardHubDepartmentModal');if(d&&!d.hidden){d.hidden=true;editingDepartmentId=null;editingDepartmentVersion=0;editingDepartmentStatus='ACTIVE';departmentOriginal=null;settingsModalHistoryPushed=false;return true}return false});
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',bind,{once:true});
  else bind();
})();
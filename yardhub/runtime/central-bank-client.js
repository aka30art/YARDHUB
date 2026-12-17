/* YARDHUB Central Bank browser adapter.
 * The GitHub data repository is the shared persistence layer. The app-level
 * USER/PIN session is separate from the per-device GitHub repository token.
 * The USER/PIN session lives in page memory only: every refresh, new tab or new window
 * asks for USER + PIN again (the company sign-in stays, see platform-session.js).
 * A session remembered by an earlier version is removed on load.
 */
(function(){
  // R&M inside WS PILOT (repair-maintenance-embed.js): share the hub page's one USER session.
  try{if(window.__YARDHUB_RM_EMBEDDED__===true&&window.parent!==window&&window.parent.DowntimeCentral){window.DowntimeCentral=window.parent.DowntimeCentral;return;}}catch{}
  const SESSION_KEY="yardhub:central-session:v1";
  let runtimeReady=false;
  let session=null;
  const staffPhotoUrls=new Map();
  try{sessionStorage.removeItem(SESSION_KEY)}catch{}
  try{localStorage.removeItem(SESSION_KEY)}catch{}

  function isOfflineRuntime(){return window.YARDHUB_GITHUB_OFFLINE===true||globalThis.__YARDHUB_GITHUB_OFFLINE__===true;}
  function endpoint(){
    const value=String(window.DOWNTIME_CENTRAL_API||"https://github-native.invalid/functions/v1/central-bank").trim();
    if(!value)throw new Error("Central Bank GitHub endpoint is not configured.");
    return value;
  }
  // Round-2 fix — one bound for every in-browser Central Bank call: the
  // fetch override installed by the edge runtime runs handlers in-process
  // and never looks at an AbortSignal, so an AbortController alone cannot
  // bound a stalled listUsers()/state() call. Race the call against the
  // same 30 s bound PR #60 uses for GitHub requests instead, and fail with
  // the same plain message. The values are duplicated here because this
  // file is a classic script and cannot import the data-store module;
  // tests/github-bootstrap-round2.test.js pins the message to the
  // canonical constant in src/infrastructure/github-data-store.js.
  const CENTRAL_REQUEST_TIMEOUT_MS=30000;
  const CENTRAL_REQUEST_TIMEOUT_MESSAGE="No answer from the server. Check your connection and try again.";
  async function call(action,body={},options={}){
    const headers={"Content-Type":"application/json"};
    if(session?.token&&!options.public)headers["x-downtime-session"]=session.token;
    let response;
    let timeout=null;
    try{
      const pending=fetch(endpoint(),{method:"POST",headers,body:JSON.stringify({action,...body})});
      // A settled race leaves the loser running: swallow its late rejection
      // so a call that already timed out never surfaces as unhandled.
      pending.catch(()=>{});
      response=await Promise.race([pending,new Promise((_,reject)=>{timeout=setTimeout(()=>{const error=new Error(CENTRAL_REQUEST_TIMEOUT_MESSAGE);error.status=0;error.code="YARDHUB_REQUEST_TIMEOUT";reject(error)},CENTRAL_REQUEST_TIMEOUT_MS)})]);
    }
    catch(error){
      if(error?.code==="YARDHUB_REQUEST_TIMEOUT")throw error;
      if(isOfflineRuntime()){
        const offlineError=new Error("Offline — showing saved data. This change was not saved.");
        offlineError.status=503;offlineError.code="YARDHUB_OFFLINE_NOT_SAVED";throw offlineError;
      }
      throw error;
    }finally{if(timeout!==null)clearTimeout(timeout)}
    let result={};
    try{result=await response.json()}catch{}
    if(!response.ok){
      const error=new Error(result.error||"That did not save. Check your connection and try again.");
      error.status=response.status;error.code=result.code||"YARDHUB_DATA_REQUEST_FAILED";
      throw error;
    }
    return result;
  }
  // The session stays in memory; nothing about the USER session is written to browser storage.
  function persistSession(){
    try{sessionStorage.removeItem(SESSION_KEY);localStorage.removeItem(SESSION_KEY)}catch{}
  }
  async function configureGitHubRuntime(runtime){
    if(!runtime||typeof runtime.handlers!=="object")throw new TypeError("A running GitHub-native WS PILOT service runtime is required.");
    runtimeReady=true;
    return true;
  }
  async function login(username,pin){
    const result=await call("login",{username,pin},{public:true});
    if(!result?.token)throw new Error("Central login did not return a session token.");
    session={authenticated:true,token:result.token,expiresAt:result.expiresAt||null,user:result.user||null};
    persistSession();
    try{
      const state=await call("get-state");
      session.user=state.user||session.user;session.centralBank=state;
      persistSession();
      return session.user;
    }catch(error){session=null;persistSession();throw error}
  }
  async function completeBrokerLogin(){throw new Error("GitHub App OAuth has been retired. Connect the private GitHub data repository, then sign in with your WS PILOT USER and PIN.")}
  async function logout(){
    try{if(session?.token&&runtimeReady)await call("logout").catch(()=>{})}
    finally{session=null;persistSession()}
    return true;
  }
  async function state(){
    if(isOfflineRuntime()){
      const database=await window.YARDHUB_GITHUB_STORE?.readDatabase?.();
      const row=database?.tables?.downtime_central_bank?.find(item=>Number(item.id)===1);
      if(!row?.payload||!session?.user)throw new Error("No previously authenticated WS PILOT user is cached for offline viewing.");
      const result={
        payload:row.payload,
        dailyOperators:database.tables.downtime_daily_operator_assignments||[],
        user:session.user,
        version:Number(row.version)||0,
        updatedAt:row.updated_at||database.cachedAt||null,
        offline:true
      };
      session.centralBank=result;persistSession();return result;
    }
    const result=await call("get-state");
    if(session){session.user=result.user||session.user;session.centralBank=result;persistSession()}
    return result;
  }
  async function listUsers(){
    if(isOfflineRuntime()){
      const database=await window.YARDHUB_GITHUB_STORE?.readDatabase?.();
      const row=database?.tables?.downtime_central_bank?.find(item=>Number(item.id)===1);
      return {users:(row?.payload?.users||[]).map(user=>({username:user.username,displayName:user.displayName||user.name||user.username}))};
    }
    return call("list-users",{}, {public:true});
  }
  const api={
    configureGitHubRuntime,
    configureBroker:configureGitHubRuntime,
    login,
    completeBrokerLogin,
    logout,
    state,
    listUsers,
    async identityDiagnostics(){return call("identity-diagnostics")},
    async resetIdentities(data){return call("identity-reset",data)},
    async provisionUserStaff(data,version,idempotencyKey){return call("user-staff-provision",{...data,version,idempotencyKey})},
    async activateProvisionedUser(userId,version){return call("user-staff-activate",{userId,version})},
    async dailyOperators(fromDate,toDate){return call("daily-operator-list",{fromDate,toDate})},
    async assignDailyOperator(dutyDate,operatorName,reason=""){return call("daily-operator-assign",{dutyDate,operatorName,reason})},
    async unlockDailyOperator(dutyDate,reason){return call("daily-operator-unlock",{dutyDate,reason})},
    async saveTracker(appData,version){return call("save-state",{appData,version})},
    async saveSettings(appData,version){return call("save-settings",{appData,version})},
    async setPlantStatus(plantOn,version){return call("set-plant-status",{plantOn,version})},
    async saveUser(data,version){return call("user-save",{...data,version})},
    async deleteUser(username,version){return call("user-delete",{username,version})},
    async removeUserStaff(userId,username,confirmation,version,staffConfirmation){return call("user-staff-remove",{userId,username,confirmation,staffConfirmation:staffConfirmation||"",version})},
    async removeStaff(staffName,confirmation,version){return call("staff-remove",{staffName,confirmation,version})},
    async bulletinAdd(pin,version){return call("bulletin-add",{...pin,version})},
    async bulletinPin(pinId,pinned,version){return call("bulletin-pin",{pinId,pinned,version})},
    async bulletinRemove(pinId,version){return call("bulletin-remove",{pinId,version})},
    async bulletinApprove(pinId,version){return call("bulletin-approve",{pinId,version})},
    async skipsSettingsAddPreset(kind,value,version){return call("skips-settings-add-preset",{kind,value,version})},
    async skipsSettingsRemovePreset(kind,value,version){return call("skips-settings-remove-preset",{kind,value,version})},
    async skipsInventorySet(inventory,version){return call("skips-inventory-set",{...inventory,version})},
    async skipsInventoryRemove(type,sizeYards,version){return call("skips-inventory-remove",{type,sizeYards,version})},
    async skipsMarkRepaired(type,sizeYards,version){return call("skips-mark-repaired",{type,sizeYards,version})},
    async bookingCreate(booking,version){return call("bookings-create",{...booking,version})},
    async bookingUpdate(booking,version){return call("bookings-update",{...booking,version})},
    async bookingMarkDelivered(bookingId,version){return call("bookings-mark-delivered",{bookingId,version})},
    async bookingMarkCollected(bookingId,damaged,version){return call("bookings-mark-collected",{bookingId,damaged:damaged===true,version})},
    async bookingCancel(bookingId,reason,version){return call("bookings-cancel",{bookingId,reason,version})},
    async bookingExchange(exchange,version){return call("bookings-exchange",{...exchange,version})},
    async bookingDelete(bookingId,confirmation,version){return call("bookings-delete",{bookingId,confirmation,version})},
    async skipsStatsReset(version){return call("skips-stats-reset",{version})},
    async vehicleCreate(vehicle,version){return call("vehicles-create",{...vehicle,version})},
    async vehicleUpdate(vehicle,version){return call("vehicles-update",{...vehicle,version})},
    async vehicleDelete(vehicleId,version){return call("vehicles-delete",{vehicleId,version})},
    async vehicleAssignmentCreate(record,version){return call("vehicle-assignments-create",{...record,version})},
    async vehicleAssignmentDelete(recordId,version){return call("vehicle-assignments-delete",{recordId,version})},
    async vehicleInspectionCreate(record,version){return call("vehicle-inspections-create",{...record,version})},
    async vehicleInspectionDelete(recordId,version){return call("vehicle-inspections-delete",{recordId,version})},
    async vehicleMileageCreate(record,version){return call("vehicle-mileage-create",{...record,version})},
    async vehicleMileageDelete(recordId,version){return call("vehicle-mileage-delete",{recordId,version})},
    async vehicleSetOnRoad(vehicleId,onRoad,version){return call("vehicles-set-on-road",{vehicleId,onRoad,version})},
    async vehiclesSettingsAddPreset(kind,value,version){return call("vehicles-settings-add-preset",{kind,value,version})},
    async vehiclesSettingsRemovePreset(kind,value,version){return call("vehicles-settings-remove-preset",{kind,value,version})},
    async saveStaff(name,profile,version){return call("staff-save",{name,profile,version})},
    async saveTiers(tiers,version){return call("tiers-save",{tiers,version})},
    async signedStaffPhotoUpload(name){return call("staff-photo-url",{name})},
    async uploadStaffOriginal(name,file){
      if(!file)throw new Error("The original PNG file is missing.");
      const bytes=file instanceof Uint8Array?file:new Uint8Array(await file.arrayBuffer());
      if(bytes.byteLength<8||bytes.byteLength>5*1024*1024)throw new Error("PNG must be between 8 bytes and 5 MB.");
      const binaryChunks=[];for(let offset=0;offset<bytes.length;offset+=0x8000)binaryChunks.push(String.fromCharCode(...bytes.subarray(offset,offset+0x8000)));
      const base64=btoa(binaryChunks.join(""));
      const staffKey=String(name||"").trim().toLowerCase().replace(/[^a-z0-9_-]/g,"-").slice(0,30);
      return call("staff-original-upload",{staffKey,mimeType:"image/png",base64});
    },
    async signedStaffPhotoRead(path){return call("staff-photo-read",{path})},
    async removeStaffPhoto(path){return call("staff-photo-remove",{path})},
    async saveReportPdf(data){return call("report-save",data)},
    async listReports(){return call("report-list")},
    async downloadReport(storagePath){return call("report-download",{storagePath})},
    async deleteReport(id,storagePath){return call("report-delete",{id,storagePath})},
    async bootstrap(data){return call("bootstrap",data,{public:true})},
    get session(){return session},
    get brokerClient(){return null},
    get githubRuntimeReady(){return runtimeReady}
  };
  window.DowntimeCentral=api;
  window.DowntimeCentral["assign-DailyOperator"]=api.assignDailyOperator;
  window.DowntimeCentral.assign_daily_operator=api.assignDailyOperator;
})();

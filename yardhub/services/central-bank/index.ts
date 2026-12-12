import { activatePendingUserStaffProvisioning, buildIdentityMigrationPreview, buildPendingUserStaffProvisioning, buildStaffRemoval, buildUserStaffRemoval, isAssignableScplStation, renameLinkedStaffDisplayName } from "../_shared/user-staff-identity.mjs";
import { canYardRolePerform, resolveYardRolePermissions, resolveYardRoleModulePermissions } from "../_shared/yard-role-resolver.mjs";
import { resolveRootsAuthority } from "../_shared/roots-authority.mjs";
import { createClient } from "../../../src/infrastructure/github-client-shim.js";

const allowedOrigin="https://aka30art.github.io";
const headers={"Access-Control-Allow-Origin":allowedOrigin,"Access-Control-Allow-Headers":"authorization, apikey, content-type, x-downtime-session","Access-Control-Allow-Methods":"POST, OPTIONS","Cache-Control":"no-store","Vary":"Origin","Content-Type":"application/json"};
const json=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers});
const tiers=["OWNER","DEVACC","ADMIN","MANAGER","SUPERVISOR","USER","SPECTATOR"];
const tierDefault:Record<string,Record<string,boolean>>={
 OWNER:{canEditTracker:true,canAccessYardHub:true,canAccessRepairMaintenance:true,canEditRepairMaintenance:true,canDeleteRepairMaintenance:true,canExportRepairMaintenanceReports:true,canControlPlantPower:true,canManageAccessRights:true,canManageUsers:true,canManageStaff:true,canManageAssignments:true,canManageSettings:true,canViewUsers:true,canViewAreaPresets:true,canManageAreaPresets:true,canViewReasonPresets:true,canManageReasonPresets:true,canViewShiftSchedule:true,canManageShiftSchedule:true,canViewDailyTasks:true,canManageDailyTasks:true,canAddDowntimeReasons:true,canDeleteRecords:true,canExportReports:true,canViewPlantOverview:true,canViewStaff:true,canViewAssignments:true,canViewDashboards:true,canViewReports:true},
 DEVACC:{canEditTracker:true,canAccessYardHub:true,canAccessRepairMaintenance:true,canEditRepairMaintenance:true,canDeleteRepairMaintenance:true,canExportRepairMaintenanceReports:true,canControlPlantPower:true,canManageAccessRights:true,canManageUsers:true,canManageStaff:true,canManageAssignments:true,canManageSettings:true,canViewUsers:true,canViewAreaPresets:true,canManageAreaPresets:true,canViewReasonPresets:true,canManageReasonPresets:true,canViewShiftSchedule:true,canManageShiftSchedule:true,canViewDailyTasks:true,canManageDailyTasks:true,canAddDowntimeReasons:true,canDeleteRecords:true,canExportReports:true,canViewPlantOverview:true,canViewStaff:true,canViewAssignments:true,canViewDashboards:true,canViewReports:true},
 ADMIN:{canEditTracker:true,canAccessYardHub:true,canAccessRepairMaintenance:true,canEditRepairMaintenance:true,canDeleteRepairMaintenance:true,canExportRepairMaintenanceReports:true,canControlPlantPower:true,canManageUsers:true,canManageStaff:true,canManageAssignments:true,canManageSettings:true,canManageAccessRights:true,canViewUsers:true,canViewAreaPresets:true,canManageAreaPresets:true,canViewReasonPresets:true,canManageReasonPresets:true,canViewShiftSchedule:true,canManageShiftSchedule:true,canViewDailyTasks:true,canManageDailyTasks:true,canAddDowntimeReasons:true,canDeleteRecords:false,canExportReports:true,canViewPlantOverview:true,canViewStaff:true,canViewAssignments:true,canViewDashboards:true,canViewReports:true},
 MANAGER:{canEditTracker:true,canAccessYardHub:true,canAccessRepairMaintenance:true,canEditRepairMaintenance:true,canDeleteRepairMaintenance:true,canExportRepairMaintenanceReports:true,canControlPlantPower:true,canManageUsers:false,canManageStaff:false,canManageAssignments:false,canManageSettings:false,canManageAccessRights:false,canViewUsers:false,canViewAreaPresets:false,canManageAreaPresets:false,canViewReasonPresets:false,canManageReasonPresets:false,canViewShiftSchedule:false,canManageShiftSchedule:false,canViewDailyTasks:false,canManageDailyTasks:false,canAddDowntimeReasons:false,canDeleteRecords:false,canExportReports:true,canViewPlantOverview:true,canViewStaff:true,canViewAssignments:true,canViewDashboards:true,canViewReports:true},
 SUPERVISOR:{canEditTracker:true,canAccessYardHub:true,canAccessRepairMaintenance:true,canEditRepairMaintenance:true,canDeleteRepairMaintenance:true,canExportRepairMaintenanceReports:true,canControlPlantPower:true,canManageUsers:false,canManageStaff:true,canManageAssignments:true,canManageSettings:false,canManageAccessRights:false,canViewUsers:false,canViewAreaPresets:false,canManageAreaPresets:false,canViewReasonPresets:true,canManageReasonPresets:false,canViewShiftSchedule:false,canManageShiftSchedule:false,canViewDailyTasks:false,canManageDailyTasks:false,canAddDowntimeReasons:true,canDeleteRecords:false,canExportReports:false,canViewPlantOverview:true,canViewStaff:true,canViewAssignments:true,canViewDashboards:true,canViewReports:true},
 USER:{canEditTracker:false,canAccessYardHub:true,canAccessRepairMaintenance:false,canEditRepairMaintenance:false,canDeleteRepairMaintenance:false,canExportRepairMaintenanceReports:false,canControlPlantPower:true,canManageUsers:false,canManageStaff:false,canManageAssignments:false,canManageSettings:false,canManageAccessRights:false,canViewUsers:false,canViewAreaPresets:false,canManageAreaPresets:false,canViewReasonPresets:false,canManageReasonPresets:false,canViewShiftSchedule:false,canManageShiftSchedule:false,canViewDailyTasks:false,canManageDailyTasks:false,canAddDowntimeReasons:false,canDeleteRecords:false,canExportReports:false,canViewPlantOverview:true,canViewStaff:true,canViewAssignments:true,canViewDashboards:true,canViewReports:true},
 SPECTATOR:{canEditTracker:false,canAccessYardHub:true,canAccessRepairMaintenance:false,canEditRepairMaintenance:false,canDeleteRepairMaintenance:false,canExportRepairMaintenanceReports:false,canControlPlantPower:true,canManageUsers:false,canManageStaff:false,canManageAssignments:false,canManageSettings:false,canManageAccessRights:false,canViewUsers:false,canViewAreaPresets:false,canManageAreaPresets:false,canViewReasonPresets:false,canManageReasonPresets:false,canViewShiftSchedule:false,canManageShiftSchedule:false,canViewDailyTasks:false,canManageDailyTasks:false,canAddDowntimeReasons:false,canDeleteRecords:false,canExportReports:false,canViewPlantOverview:false,canViewStaff:false,canViewAssignments:false,canViewDashboards:false,canViewReports:false}
};
const cryptoHex=(bytes:Uint8Array)=>Array.from(bytes,b=>b.toString(16).padStart(2,"0")).join("");
const digest=async(s:string)=>cryptoHex(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(s))));
const hmacDigest=async(secret:string,s:string)=>{
 const key=await crypto.subtle.importKey("raw",new TextEncoder().encode(secret),{name:"HMAC",hash:"SHA-256"},false,["sign"]);
 return cryptoHex(new Uint8Array(await crypto.subtle.sign("HMAC",key,new TextEncoder().encode(s))));
};
async function hashPin(pin:string,salt:string){const key=await crypto.subtle.importKey("raw",new TextEncoder().encode(pin),"PBKDF2",false,["deriveBits"]);return cryptoHex(new Uint8Array(await crypto.subtle.deriveBits({name:"PBKDF2",salt:new TextEncoder().encode(salt),iterations:150000,hash:"SHA-256"},key,256)))}
async function verifyPin(pin:string,user:any){return user?.pinSalt&&user?.pinHash&&await hashPin(pin,user.pinSalt)===user.pinHash}
// Delete one STAFF member's stored photo objects, before the profile itself
// is committed as deleted (same fail-safe order as the R&M fault delete,
// which removes stored evidence first: if storage deletion fails, the
// record deletion is refused and nothing is deleted).
// - GitHub storage bucket object at photo.photoPath ("downtime-staff-photos",
//   "<slug>/<uuid>") — the same bucket and path format as staff-photo-url /
//   staff-photo-remove. Removal is verified by listing the slug folder and
//   confirming the path is gone (the identity-reset verification pattern).
// - GitHub original PNG at assets/staff/originals/<slug>/original.png in
//   aka30art/DOWNTIME (same GET-for-sha then DELETE pattern as
//   staff-original-upload / identity-reset). A 404 means it is already gone.
//   If an original exists but GITHUB_STAFF_IMAGE_TOKEN is not configured,
//   deletion is refused rather than leaving the original behind.
// The inline thumbnail (profile.photo) is part of the profile JSON and is
// deleted with the profile; there is no separate object for it.
// Throws on any failure; the caller must return the error and must NOT
// commit the profile deletion.
async function deleteStaffPhotoObjects(db:any, photo:{photoPath:string|null,photoOriginalStored:boolean,photoSlug:string}):Promise<{bucketObjectsRemoved:number,githubOriginalDeleted:boolean}>{
 const result={bucketObjectsRemoved:0,githubOriginalDeleted:false};
 if(photo.photoPath){
  const path=String(photo.photoPath);
  const parts=path.split("/");
  if(parts.length!==2||!/^[a-z0-9_-]{1,80}$/i.test(parts[0])||!/^[0-9a-f-]{36}$/i.test(parts[1]))throw new Error("Staff photo path is invalid. STAFF profile was not deleted.");
  const {error}=await db.storage.bucket("downtime-staff-photos").remove([path]);
  if(error)throw new Error("Staff photo could not be deleted from central storage. STAFF profile was not deleted.");
  const {data:listData,error:listError}=await db.storage.bucket("downtime-staff-photos").list(parts[0],{limit:1000});
  if(listError)throw new Error("Staff photo deletion could not be verified. STAFF profile was not deleted.");
  if((listData||[]).some((entry:any)=>parts[0]+"/"+String(entry?.name||"")===path))throw new Error("Staff photo is still present after deletion. STAFF profile was not deleted.");
  result.bucketObjectsRemoved=1;
 }
 const slug=String(photo.photoSlug||"");
 if(slug){
  const githubPhotoToken=String(Deno.env.get("GITHUB_STAFF_IMAGE_TOKEN")||"");
  const githubHeaders:Record<string,string>={"Accept":"application/vnd.github+json","X-GitHub-Api-Version":"2022-11-28"};
  if(githubPhotoToken)githubHeaders.Authorization="Bearer "+githubPhotoToken;
  const fileApi="https://api.github.com/repos/aka30art/DOWNTIME/contents/assets/staff/originals/"+encodeURIComponent(slug)+"/original.png";
  const current=await fetch(fileApi+"?ref=main",{headers:githubHeaders});
  if(current.status===404){
   // No GitHub original for this staff member: nothing to delete.
  }else if(!current.ok){
   throw new Error("GitHub STAFF original photo lookup failed. STAFF profile was not deleted.");
  }else{
   if(!githubPhotoToken)throw new Error("GitHub STAFF original photo exists but the deletion token is not configured. STAFF profile was not deleted.");
   const currentJson=await current.json();
   if(!currentJson?.sha)throw new Error("GitHub STAFF original photo lookup failed. STAFF profile was not deleted.");
   const deleted=await fetch(fileApi,{method:"DELETE",headers:{...githubHeaders,"Content-Type":"application/json"},body:JSON.stringify({message:"Remove STAFF original photo on permanent staff removal: "+slug,sha:String(currentJson.sha),branch:"main"})});
   if(!deleted.ok)throw new Error("GitHub STAFF original photo deletion failed. STAFF profile was not deleted.");
   result.githubOriginalDeleted=true;
  }
 }
 return result;
}
function safeUser(u:any){return {username:u.username,tier:u.tier,enabled:u.enabled!==false,displayName:u.displayName||u.username,userId:u.userId||null,staffId:u.staffId||null,rootsAuthority:u.rootsAuthority||null,yardRolePermissions:u.yardRolePermissions||null}}
// Pending (PROVISIONING) STAFF lives only in staff.profiles until its USER is activated;
// it must not be mirrored into the DOWNTIME compatibility copy of the STAFF profiles.
function withoutPendingStaff(profiles:any){const copy:Record<string,any>={};for(const [name,profile] of Object.entries(profiles||{}) as [string,any][]){if(String(profile?.status||"").toUpperCase()==="PROVISIONING"&&profile?.linkedUserId)continue;copy[name]=profile}return copy}
const lockedRolePrivileges:Record<string,Record<string,boolean>>={
 OWNER:{canEditTracker:true,canAccessYardHub:true,canAccessRepairMaintenance:true,canEditRepairMaintenance:true,canDeleteRepairMaintenance:true,canExportRepairMaintenanceReports:true,canManageAccessRights:true,canManageUsers:true,canManageStaff:true,canManageAssignments:true,canManageSettings:true,canViewUsers:true,canViewAreaPresets:true,canManageAreaPresets:true,canViewReasonPresets:true,canManageReasonPresets:true,canViewShiftSchedule:true,canManageShiftSchedule:true,canViewDailyTasks:true,canManageDailyTasks:true,canAddDowntimeReasons:true,canDeleteRecords:true,canExportReports:true,canViewPlantOverview:true,canViewStaff:true,canViewAssignments:true,canViewDashboards:true,canViewReports:true},
 DEVACC:{canEditTracker:true,canAccessYardHub:true,canAccessRepairMaintenance:true,canEditRepairMaintenance:true,canDeleteRepairMaintenance:true,canExportRepairMaintenanceReports:true,canManageAccessRights:true,canManageUsers:true,canManageStaff:true,canManageAssignments:true,canManageSettings:true,canViewUsers:true,canViewAreaPresets:true,canManageAreaPresets:true,canViewReasonPresets:true,canManageReasonPresets:true,canViewShiftSchedule:true,canManageShiftSchedule:true,canViewDailyTasks:true,canManageDailyTasks:true,canAddDowntimeReasons:true,canDeleteRecords:true,canExportReports:true,canViewPlantOverview:true,canViewStaff:true,canViewAssignments:true,canViewDashboards:true,canViewReports:true},
};
function addStableRecordIds(weeks:any){
 const copy=structuredClone(weeks||{});
 for(const [weekKey,week] of Object.entries(copy) as [string,any][]){
  const days=Array.isArray(week?.days)?week.days:[];
  days.forEach((day:any,dayIndex:number)=>{
   if(!Array.isArray(day?.entries))return;
   day.entries=day.entries.map((entry:any,entryIndex:number)=>{
    if(!entry||typeof entry!=="object"||Array.isArray(entry))return entry;
    const recordId=typeof entry.recordId==="string"&&entry.recordId?entry.recordId:`legacy-${weekKey}-${dayIndex}-${entryIndex}`;
    return {...entry,recordId};
   });
  });
 }
 return copy;
}
function normalizeBank(p:any){
 const b=p||{};
 b.appData=b.appData||{};
 b.users=Array.isArray(b.users)?b.users:[];
 const storedTiers=b.tiers&&typeof b.tiers==="object"?b.tiers:{};
 b.tiers=Object.fromEntries(tiers.map(tier=>[tier,{...tierDefault[tier],...(storedTiers[tier]||{})}]));
 for(const [tier,permissions] of Object.entries(lockedRolePrivileges))Object.assign(b.tiers[tier],permissions);
 b.staff=b.staff||{roster:[],profiles:{}};
 b.bulletin=b.bulletin&&Array.isArray(b.bulletin.pins)?{pins:b.bulletin.pins.filter((pin:any)=>pin&&typeof pin==="object")}:{pins:[]};
 b.skips=(()=>{const raw=b.skips&&typeof b.skips==="object"&&!Array.isArray(b.skips)?b.skips:{};const seen=new Set<string>();const inventory=(Array.isArray(raw.inventory)?raw.inventory:[]).filter((r:any)=>r&&typeof r==="object"&&typeof r.type==="string"&&String(r.type).trim()&&Number.isInteger(Number(r.sizeYards))).map((r:any)=>({type:String(r.type).trim(),sizeYards:Number(r.sizeYards),owned:Math.max(0,Number(r.owned)||0),outOfService:Math.max(0,Number(r.outOfService)||0)})).filter((r:any)=>{const key=r.type.toLowerCase()+"|"+r.sizeYards;if(seen.has(key))return false;seen.add(key);return true;});const types=Array.isArray(raw.settings?.types)&&raw.settings.types.length?raw.settings.types.filter((x:any)=>typeof x==="string"&&String(x).trim()).map((x:any)=>String(x).trim()):[];const sizes=Array.isArray(raw.settings?.sizes)&&raw.settings.sizes.length?raw.settings.sizes.map((x:any)=>Number(x)).filter((n:number)=>Number.isInteger(n)&&n>=1&&n<=60):[];return {inventory,settings:{types,sizes,statsResetAt:typeof raw.settings?.statsResetAt==="string"&&raw.settings.statsResetAt&&!isNaN(Date.parse(raw.settings.statsResetAt))?raw.settings.statsResetAt:null}};})();
 b.bookings=(()=>{const raw=b.bookings&&typeof b.bookings==="object"&&!Array.isArray(b.bookings)?b.bookings:{};return {bookings:Array.isArray(raw.bookings)?raw.bookings.filter((bk:any)=>bk&&typeof bk==="object"):[],customers:Array.isArray(raw.customers)?raw.customers.filter((c:any)=>c&&typeof c==="object"):[]};})();
 b.vehicles=(()=>{const raw=b.vehicles&&typeof b.vehicles==="object"&&!Array.isArray(b.vehicles)?b.vehicles:{};const list=(value:any)=>Array.isArray(value)?value.filter((r:any)=>r&&typeof r==="object"&&!Array.isArray(r)):[];const presetList=(value:any)=>Array.isArray(value)?[...new Set(value.filter((x:any)=>typeof x==="string"&&String(x).trim()).map((x:any)=>String(x).trim()))]:[];return {vehicles:list(raw.vehicles),assignments:list(raw.assignments),inspections:list(raw.inspections),mileage:list(raw.mileage),presets:{brands:presetList(raw.presets?.brands),types:presetList(raw.presets?.types),sizes:presetList(raw.presets?.sizes)}};})();
 b.statsSource=b.statsSource||{weeks:b.appData.weeks||{}};
 return b;
}
const centralConfigDays=["MONDAY","TUESDAY","WEDNESDAY","THURSDAY","FRIDAY","SATURDAY","SUNDAY"];
function configString(value:any,label:string,max=120){
 const result=String(value??"").trim();
 if(result.length>max)throw new Error(label+" must be "+max+" characters or fewer");
 return result;
}
function configStringList(value:any,label:string,maxItems=250,maxLength=100){
 if(!Array.isArray(value))throw new Error(label+" must be a list");
 const result:string[]=[],seen=new Set<string>();
 for(const raw of value){
  if(typeof raw!=="string")throw new Error(label+" entries must be text");
  const item=raw.trim();if(!item)continue;
  if(item.length>maxLength)throw new Error(label+" entries must be "+maxLength+" characters or fewer");
  const key=item.toLocaleLowerCase();if(seen.has(key))throw new Error(label+" contains a duplicate entry: "+item);
  seen.add(key);result.push(item);if(result.length>maxItems)throw new Error(label+" cannot contain more than "+maxItems+" entries");
 }
 return result;
}
function normalizeCentralConfig(input:any){
 if(!input||typeof input!=="object"||Array.isArray(input))throw new Error("Configuration object required");
 if(JSON.stringify(input).length>250000)throw new Error("Configuration is too large");
 if(Number(input.schemaVersion)!==1)throw new Error("Unsupported configuration schema version");
 const rawNavigation=input.navigation&&typeof input.navigation==="object"&&!Array.isArray(input.navigation)?input.navigation:{};
 const navigationDefaults={overview:"Overview",organisation:"Organisation",structure:"Plant & Areas",libraries:"Operational Libraries",defaults:"System Defaults",history:"Version History",navigation:"Menu & Labels"};
 const navigation:Record<string,string>={};
 for(const [key,fallback] of Object.entries({...navigationDefaults,modules:"Module Registry",controls:"System Controls",information:"System Information"})){const value=configString(rawNavigation[key]??fallback,"Navigation label",40);navigation[key]=value||fallback;}
 const modules=configStringList(input.modules||[],"Module registry",100,80);
 const organization=input.organization||{},structure=input.structure||{},libraries=input.libraries||{},defaults=input.defaults||{};
 const companyName=configString(organization.companyName,"Company name",120);
 const siteCode=configString(organization.siteCode,"Site code",32);
 const timezone=configString(organization.timezone||"Europe/London","Timezone",64);
 const locale=configString(organization.locale||"en-GB","Locale",20);
 try{new Intl.DateTimeFormat("en-GB",{timeZone:timezone}).format(new Date())}catch{throw new Error("Timezone must be a valid IANA timezone")}
 const shiftSchedule=defaults.shiftSchedule&&typeof defaults.shiftSchedule==="object"&&!Array.isArray(defaults.shiftSchedule)?structuredClone(defaults.shiftSchedule):{};
 if(JSON.stringify(shiftSchedule).length>60000)throw new Error("Shift schedule is too large");
 const shiftPresets=Array.isArray(defaults.shiftPresets)?defaults.shiftPresets.slice(0,50).map((preset:any)=>{
  if(!preset||typeof preset!=="object"||Array.isArray(preset)||!preset.config||typeof preset.config!=="object"||Array.isArray(preset.config))throw new Error("Shift presets must contain a name and configuration");
  return {name:configString(preset.name,"Shift preset name",60),config:preset.config};
 }).filter((preset:any)=>preset.name):[];
 const weekStartsOn=String(defaults.weekStartsOn||"MONDAY").toUpperCase();
 if(!centralConfigDays.includes(weekStartsOn))throw new Error("Week start must be a valid day");
 const operatingDays=configStringList(defaults.operatingDays||centralConfigDays.slice(0,6),"Operating days",7,12).map((day:string)=>day.toUpperCase());
 if(operatingDays.some(day=>!centralConfigDays.includes(day)))throw new Error("Operating days contain an invalid day");
 const breakDeductionMinutes=Number(defaults.breakDeductionMinutes);
 if(!Number.isInteger(breakDeductionMinutes)||breakDeductionMinutes<0||breakDeductionMinutes>240)throw new Error("Break deduction must be between 0 and 240 minutes");
 return {
  schemaVersion:1,
  navigation,
  modules,
  organization:{companyName,siteCode,timezone,locale},
  structure:{sites:configStringList(structure.sites||[],"Sites"),plants:configStringList(structure.plants||[],"Plants"),areas:configStringList(structure.areas||[],"Plant areas"),stations:configStringList(structure.stations||[],"Stations")},
  libraries:{areaPresets:configStringList(libraries.areaPresets||[],"Area presets"),downtimeReasons:configStringList(libraries.downtimeReasons||[],"Downtime reasons"),dailyTaskPresets:configStringList(libraries.dailyTaskPresets||[],"Daily task presets",250,120),equipmentCategories:configStringList(libraries.equipmentCategories||[],"Equipment categories"),eventCategories:configStringList(libraries.eventCategories||[],"Event categories"),statusCategories:configStringList(libraries.statusCategories||[],"Status categories")},
  defaults:{shiftSchedule,shiftPresets,weekStartsOn,operatingDays,breakDeductionMinutes}
 };
}

Deno.serve(async(req)=>{
 if(req.method==="OPTIONS"){if(req.headers.get("origin")&&req.headers.get("origin")!==allowedOrigin)return new Response("Forbidden",{status:403});return new Response("ok",{headers})}
 if(req.headers.get("origin")&&req.headers.get("origin")!==allowedOrigin)return json({error:"Origin denied"},403);
 if(req.method!=="POST")return json({error:"POST only"},405);
 const url=Deno.env.get("GITHUB_DATA_URL"),key=Deno.env.get("GITHUB_DATA_KEY");if(!url||!key)return json({error:"Server config missing"},500);
 const db=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}});
 let body:any;try{body=await req.json()}catch{return json({error:"Bad JSON"},400)}
 const action=body?.action;
 const {data:row,error:loadErr}=await db.from("downtime_central_bank").select("payload,version,updated_at").eq("id",1).maybeSingle();
 if(loadErr)return json({error:"Central data bank unavailable"},500);
 let bank=normalizeBank(row?.payload);
 if(action==="bootstrap"){
   const {data:setupCode,error:setupCodeError}=await db.rpc("downtime_get_bootstrap_code");if(setupCodeError||typeof setupCode!=="string"||!setupCode)return json({error:"Bootstrap code is not configured in the data vault"},503);if(typeof body.bootstrapCode!=="string"||body.bootstrapCode!==setupCode)return json({error:"Bootstrap code invalid"},401);
   if(bank.users.length>0)return json({error:"Bootstrap already completed"},409);
   // Multi-company mode: a company created by the platform DEV ROOT names its own first OWNER.
   // Single-company installations keep the fixed in-company DEV root (unchanged behaviour).
   const firstOwnerMode=Deno.env.get("YARDHUB_FIRST_OWNER_MODE")==="company";
   const suppliedUsername=String(body.username||"").trim(),username=firstOwnerMode?suppliedUsername:"DEV",pin=String(body.pin||"");
   if(firstOwnerMode){if(!/^[A-Za-z0-9_.-]{2,32}$/.test(username)||!/^[0-9]{4,8}$/.test(pin))return json({error:"First OWNER username must be 2-32 letters, digits, dot, dash or underscore; PIN must be 4-8 digits"},400)}
   else if(suppliedUsername.toUpperCase()!=="DEV"||!/^[0-9]{4,8}$/.test(pin))return json({error:"The root OWNER username is fixed as DEV; PIN must be 4-8 digits"},400);
   const salt=cryptoHex(crypto.getRandomValues(new Uint8Array(16)));
   bank.users=[{username,displayName:username,tier:"OWNER",enabled:true,pinSalt:salt,pinHash:await hashPin(pin,salt)}];
   const {data:bootWrite,error}=await db.from("downtime_central_bank").update({payload:bank,version:(row?.version||0)+1,updated_at:new Date().toISOString()}).eq("id",1).eq("version",row?.version||0).select("id").maybeSingle();
   if(error||!bootWrite)return json({error:"Bootstrap conflict; refresh and retry"},409);
   await db.from("downtime_central_audit").insert({username,action:"bootstrap",details:{}});
   return json({ok:true,message:"Owner account initialized. Sign in."});
 }
 if(action==="login"){
   const username=String(body.username||"").trim(),pin=String(body.pin||""),rateKey=username.toLowerCase();
   if(pin.length>8||!username||!/^[0-9]{4,8}$/.test(pin))return json({error:"Invalid credentials"},401);
   const cutoff=new Date(Date.now()-5*60*1000).toISOString();
   const {count:failedCount,error:rateError}=await db.from("downtime_central_audit").select("id",{count:"exact",head:true}).eq("username",rateKey).eq("action","login-failed").gte("created_at",cutoff);
   if(rateError)return json({error:"Login service temporarily unavailable"},503);
   if((failedCount||0)>=5)return json({error:"Too many failed attempts. Try again in five minutes."},429);
   const user=bank.users.find((u:any)=>u.username.toLowerCase()===rateKey&&u.enabled!==false);
   const pinCandidate=user?.pinSalt&&user?.pinHash?user:{pinSalt:"central-login-dummy-salt",pinHash:"0".repeat(64)};
   const validPin=await verifyPin(pin,pinCandidate);
   if(!user||!validPin){await db.from("downtime_central_audit").insert({username:rateKey,action:"login-failed",details:{}});return json({error:"Invalid username or PIN"},401);}
   // Prune expired sessions on every successful sign-in (12 Dec 2026):
   // sessions were only ever deleted on logout / user removal / identity
   // reset, so expired rows accumulated forever and would eventually
   // break sign-in. A session is valid only while expires_at is in the
   // future (see the gt check below), so rows at or before now can
   // never authenticate again and are safe to delete; active sessions
   // are untouched. Pruning is fail-open: if it errors, sign-in still
   // proceeds and the next successful sign-in retries the prune.
   try{await db.from("downtime_central_sessions").delete().lte("expires_at",new Date().toISOString());}catch{/* pruning must never block sign-in */}
   const token=cryptoHex(crypto.getRandomValues(new Uint8Array(32))),tokenHash=await digest(token),expires=new Date(Date.now()+12*60*60*1000);
   const {error}=await db.from("downtime_central_sessions").insert({token_hash:tokenHash,username:user.username,expires_at:expires.toISOString()});
   if(error)return json({error:"Session creation failed"},500);
   await db.from("downtime_central_audit").insert({username:user.username,action:"login",details:{}});
   return json({token,expiresAt:expires.toISOString(),user:safeUser(user)});
 }
 if(action==="list-users"&&!req.headers.get("x-downtime-session"))return json({users:bank.users.filter((u:any)=>u.enabled!==false).map((u:any)=>({username:u.username}))});
 const token=req.headers.get("x-downtime-session")||"",tokenHash=await digest(token);
 const {data:session}=await db.from("downtime_central_sessions").select("username,expires_at").eq("token_hash",tokenHash).gt("expires_at",new Date().toISOString()).maybeSingle();
 if(!session)return json({error:"Session expired. Sign in again."},401);
 const currentUser=bank.users.find((u:any)=>u.username===session.username&&u.enabled!==false);
 if(!currentUser)return json({error:"Account disabled"},401);
 const [{data:rootsBootstrap,error:rootsBootstrapError},{data:rootsAssignment,error:rootsAssignmentError}]=await Promise.all([
   db.from("downtime_roots_bootstrap").select("user_id").eq("singleton",true).maybeSingle(),
   currentUser.userId?db.from("downtime_roots_assignments").select("user_id,staff_id,roots_class,status").eq("user_id",currentUser.userId).maybeSingle():Promise.resolve({data:null,error:null})
 ]);
 if(rootsBootstrapError||rootsAssignmentError)return json({error:"Protected ROOTS identity registry is unavailable."},503);
 const rootsAuthority=resolveRootsAuthority(currentUser,rootsAssignment,rootsBootstrap?.user_id||null);
 const tier=currentUser.tier,storedPrivileges=bank.tiers[tier]||{},priv={...tierDefault[tier],...storedPrivileges};
 if(lockedRolePrivileges[tier])Object.assign(priv,lockedRolePrivileges[tier]);
 const currentUsername=String(currentUser.username||"").trim().toUpperCase();
 const isDevRoot=rootsAuthority==="DEV";
 const isRootAuthority=["DEV","DEV1","ADMIN"].includes(rootsAuthority||"");
 // Permanent staff/user removal: any ROOTS authority (DEV, DEV1, ADMIN),
 // plus the DEV root account by tier when no ROOTS assignment resolves in
 // this session — OWNER is held only by the root, DEVACC is DEV-controlled
 // and root-equivalent, and the DEV username is protected. A legacy ADMIN
 // tier alone does NOT confer this, and a Yard Role (however senior) never
 // does. isDevRoot is deliberately left untouched: identity-reset,
 // identity-diagnostics and the DEVACC-account protection stay DEV-only.
 const isPermanentDeleteRoot=isRootAuthority||String(currentUser.username||"").trim().toUpperCase()==="DEV"||["OWNER","DEVACC"].includes(String(tier||"").toUpperCase());
 let resolvedYardRole:any=null;
 let moduleRights:any=null;
 const hasCanonicalIdentity=Boolean(currentUser.userId||currentUser.staffId);
 if(hasCanonicalIdentity&&!isRootAuthority){
   if(currentUser.enabled!==true||currentUser.status!=="ACTIVE"||!currentUser.userId||!currentUser.staffId)return json({error:"Canonical USER/STAFF identity is not active or complete."},403);
   const {data:yardAssignment,error:yardAssignmentError}=await db.from("yard_role_assignments")
     .select("user_id,staff_id,yard_role_id,status").eq("user_id",currentUser.userId).eq("status","ACTIVE").maybeSingle();
   if(yardAssignmentError)return json({error:"Canonical WORKSITE ROLE assignment is unavailable."},503);
   if(!yardAssignment||String(yardAssignment.staff_id).toLowerCase()!==String(currentUser.staffId).toLowerCase()||
      (currentUser.yardRoleId&&String(yardAssignment.yard_role_id).toLowerCase()!==String(currentUser.yardRoleId).toLowerCase()))
     return json({error:"An active reciprocal WORKSITE ROLE assignment is required for this department."},403);
   const [{data:yardRole,error:yardRoleError},{data:departmentRows,error:departmentRowsError}]=await Promise.all([
     db.from("yard_roles").select("id,name,description,status").eq("id",yardAssignment.yard_role_id).eq("status","ACTIVE").maybeSingle(),
     db.from("yard_role_department_permissions").select("yard_role_id,department,can_view,can_enter,can_edit,can_manage").eq("yard_role_id",yardAssignment.yard_role_id),
   ]);
   if(yardRoleError||departmentRowsError||!yardRole)return json({error:"Canonical WORKSITE ROLE permission profile is unavailable."},503);
   try{resolvedYardRole=resolveYardRolePermissions(yardRole,departmentRows||[])}
   catch(error){return json({error:error instanceof Error?error.message:"Canonical WORKSITE ROLE permission profile is invalid."},503)}
   moduleRights=resolveYardRoleModulePermissions(resolvedYardRole);
   const downtime=moduleRights.DOWNTIME;
   const staffManagement=moduleRights["Staff & Management"];
   const hasConnectedModuleAccess=Object.values(moduleRights).some((rights:any)=>rights.view||rights.enter||rights.edit||rights.manage);
   if(!hasConnectedModuleAccess)return json({error:"This USER has no access to a connected application module."},403);
   Object.assign(priv,{
     canEditTracker:downtime.enter||downtime.edit||downtime.manage,
     canDeleteRecords:downtime.manage,
     canExportReports:downtime.view,
     canViewPlantOverview:downtime.view,
     canViewDashboards:downtime.view,
     canViewReports:downtime.view,
     canControlPlantPower:false,
     canManageStaff:staffManagement.manage===true,
     canEnterStaff:staffManagement.enter===true,
     canEditStaff:staffManagement.edit===true,
     canViewStaff:staffManagement.view===true,
     canManageAssignments:staffManagement.manage===true,
     canViewAssignments:staffManagement.view===true,
     canManageAccessRights:false,
     canManageSettings:downtime.manage===true,
     canViewStations:staffManagement.view===true||downtime.view===true,
     canViewAreaPresets:downtime.view,canManageAreaPresets:downtime.manage===true,
     canViewReasonPresets:downtime.view,canManageReasonPresets:downtime.manage===true,
     canViewShiftSchedule:downtime.view,canManageShiftSchedule:downtime.manage===true,
     canViewDailyTasks:downtime.view,canManageDailyTasks:downtime.manage===true,
     canAddDowntimeReasons:downtime.manage===true,
   });
   // Bulletin Board: optional sixth access row. MANAGE on Bulletin also
   // approves purchase requests (there is no separate approve flag).
   const bulletinRights=moduleRights["Bulletin Board"]||{};
   Object.assign(priv,{canViewBulletin:bulletinRights.view===true,canAddBulletin:bulletinRights.enter===true,canManageBulletin:bulletinRights.manage===true,canApproveBulletin:bulletinRights.manage===true});
   // SKIPS and BOOKING: optional seventh/eighth access rows.
   // A role stored without a row resolves to OFF (resolver default), so
   // these are all false until the role is re-saved. Booking "create" is
   // the enter flag; delivered/collected are enter too; edit/cancel/
   // exchange and mark-repaired are edit; inventory changes, preset
   // changes and backdating are manage.
   const skipsRights=moduleRights["SKIP MANAGEMENT"]||{};
   const bookingRights=moduleRights["BOOKING"]||{};
   Object.assign(priv,{canViewSkips:skipsRights.view===true,canAddSkips:skipsRights.enter===true,canEditSkips:skipsRights.edit===true,canManageSkips:skipsRights.manage===true,canViewBooking:bookingRights.view===true,canCreateBooking:bookingRights.enter===true,canEditBooking:bookingRights.edit===true,canManageBooking:bookingRights.manage===true});
   // VEHICLE MANAGEMENT: optional ninth access row, missing row = OFF.
   const vehiclesRights=moduleRights["VEHICLE MANAGEMENT"]||{};
   Object.assign(priv,{canViewVehicles:vehiclesRights.view===true,canAddVehicles:vehiclesRights.enter===true,canEditVehicles:vehiclesRights.edit===true,canManageVehicles:vehiclesRights.manage===true});
 }
 if(isRootAuthority){
   Object.assign(priv,{
     canEditTracker:true,canDeleteRecords:true,canExportReports:true,canViewPlantOverview:true,canViewDashboards:true,canViewReports:true,
     canControlPlantPower:true,
   });
   if(rootsAuthority!=="DEV"){
     Object.assign(priv,{canManageSettings:true,canManageAccessRights:false});
   }
   Object.assign(priv,{canManageStaff:true,canEnterStaff:true,canEditStaff:true,canViewStaff:true,canManageAssignments:true,canViewAssignments:true});
   Object.assign(priv,{canViewBulletin:true,canAddBulletin:true,canManageBulletin:true,canApproveBulletin:true});
   Object.assign(priv,{canViewSkips:true,canAddSkips:true,canEditSkips:true,canManageSkips:true,canViewBooking:true,canCreateBooking:true,canEditBooking:true,canManageBooking:true,canViewVehicles:true,canAddVehicles:true,canEditVehicles:true,canManageVehicles:true});
 }
 // Bulletin Board is a ROOTS action too (PR #24 rule): the DEV root account
 // by tier/username may add, pin, remove and approve even when no ROOTS
 // assignment resolves in this session. isPermanentDeleteRoot already
 // encodes that rule; the canonical Bulletin row is checked above.
 if(isPermanentDeleteRoot)Object.assign(priv,{canViewBulletin:true,canAddBulletin:true,canManageBulletin:true,canApproveBulletin:true});
 if(isPermanentDeleteRoot)Object.assign(priv,{canViewSkips:true,canAddSkips:true,canEditSkips:true,canManageSkips:true,canViewBooking:true,canCreateBooking:true,canEditBooking:true,canManageBooking:true,canViewVehicles:true,canAddVehicles:true,canEditVehicles:true,canManageVehicles:true});
 // Ordinary USER directory operations follow Staff Management MANAGE; protected control-plane governance remains immutable DEV-only.
 priv.canManageUsers=["DEV","DEV1","ADMIN"].includes(rootsAuthority||"")||(hasCanonicalIdentity&&resolvedYardRole&&moduleRights["Staff & Management"]?.manage===true);priv.canViewUsers=["DEV","DEV1","ADMIN"].includes(rootsAuthority||"")||(hasCanonicalIdentity&&resolvedYardRole&&(moduleRights["Staff & Management"]?.view===true||moduleRights["Staff & Management"]?.manage===true));
 const isCentralAdmin=isDevRoot;
 const isCentralBankAccess=isDevRoot;
 if(action==="user-staff-provision"){
   if(!priv.canManageUsers)return json({error:"Management MANAGE permission or immutable DEV authority is required to provision USER + STAFF identities."},403);
   const username=String(body.username||"").trim(),displayName=String(body.displayName||"").trim(),pin=String(body.pin||"");
   const idempotencyKey=String(body.idempotencyKey||""),requestedYardRoleId=String(body.requestedYardRoleId||"");
   const staffFields=body.staff&&typeof body.staff==="object"&&!Array.isArray(body.staff)?body.staff:{};
   if(!/^[0-9a-f-]{36}$/i.test(idempotencyKey))return json({error:"A UUID idempotency key is required."},400);
   if(!/^[0-9]{4,8}$/.test(pin))return json({error:"PIN must contain 4–8 digits."},400);
   const fingerprintSecret=Deno.env.get("DOWNTIME_IDENTITY_FINGERPRINT_SECRET")||"";
   if(fingerprintSecret.length<32)return json({error:"Identity provisioning fingerprint secret is not configured. USER remains uncreated."},503);
   const requestFingerprint=await hmacDigest(fingerprintSecret,JSON.stringify({username,displayName,pin,staff:staffFields,requestedYardRoleId}));
   try{
     const pinSalt=cryptoHex(crypto.getRandomValues(new Uint8Array(16)));
     const pending=buildPendingUserStaffProvisioning(bank,{
       userFields:{username,displayName},staffFields,idempotencyKey,requestedYardRoleId,requestFingerprint,
       userId:crypto.randomUUID(),staffId:crypto.randomUUID(),pinSalt,pinHash:await hashPin(pin,pinSalt),actorUserId:currentUser.userId,actorUsername:currentUser.username,actorDisplayName:currentUser.displayName||currentUser.username
     });
     if(pending.replayed)return json({ok:true,replayed:true,version:Number(row?.version||0),userId:pending.receipt.userId,staffId:pending.receipt.staffId,stage:pending.receipt.stage,requestedYardRoleId:pending.receipt.requestedYardRoleId});
     if(!pending.auditEvent)return json({error:"Provisioning audit event is missing."},500);
     if(!Number.isInteger(Number(body.version))||Number(body.version)!==Number(row?.version||0))return json({error:"Central USER directory changed. Refresh and retry provisioning."},409);
     const {data:commit,error:commitError}=await db.rpc("downtime_central_commit_identity_event",{
       p_expected_version:Number(body.version),
       p_payload:pending.payload,
       p_actor_username:currentUser.username,
       p_action:pending.auditEvent.action,
       p_details:pending.auditEvent
     });
     if(commitError||!commit)return json({error:commitError?.message?.includes("VERSION_CONFLICT")?"Central USER directory changed. Refresh and retry provisioning.":"USER/STAFF provisioning commit failed."},409);
     return json({ok:true,replayed:false,version:Number(commit.version),userId:pending.receipt.userId,staffId:pending.receipt.staffId,stage:pending.receipt.stage,requestedYardRoleId},201);
   }catch(error){return json({error:error instanceof Error?error.message:"Invalid USER/STAFF provisioning request."},400)}
 }
 if(action==="user-staff-activate"){
   if(!priv.canManageUsers)return json({error:"Management MANAGE permission or immutable DEV authority is required to activate USER identities."},403);
   if(Deno.env.get("DOWNTIME_CANONICAL_AUTH_READY")!=="true")return json({error:"Canonical USER sessions and WORKSITE ROLE authorization are not yet active. The USER remains disabled."},503);
   const userId=String(body.userId||"");
   if(!/^[0-9a-f-]{36}$/i.test(userId))return json({error:"Immutable USER ID required."},400);
   const target=bank.users.find((item:any)=>String(item.userId||"").toLowerCase()===userId.toLowerCase());
   if(!target)return json({error:"Provisioned USER was not found."},404);
   const {data:assignment,error:assignmentError}=await db.from("yard_role_assignments")
     .select("user_id,staff_id,yard_role_id,status,version,verified_at")
     .eq("user_id",target.userId).eq("status","ACTIVE").maybeSingle();
   if(assignmentError||!assignment)return json({error:"A persisted active canonical WORKSITE ROLE assignment is required; USER remains inactive."},409);
   const {data:role,error:roleError}=await db.from("yard_roles").select("id,name,description,status").eq("id",assignment.yard_role_id).eq("status","ACTIVE").maybeSingle();
   const {data:permissions,error:permissionsError}=await db.from("yard_role_department_permissions").select("yard_role_id,department,can_view,can_enter,can_edit,can_manage").eq("yard_role_id",assignment.yard_role_id);
   if(roleError||permissionsError||!role)return json({error:"Assigned canonical WORKSITE ROLE is no longer active."},409);
   try{resolveYardRolePermissions(role,permissions||[])}catch(error){return json({error:error instanceof Error?error.message:"Assigned WORKSITE ROLE permission matrix is no longer valid."},409)}
   const roleAssignment={userId:assignment.user_id,staffId:assignment.staff_id,yardRoleId:assignment.yard_role_id,status:assignment.status,version:Number(assignment.version),verifiedAt:assignment.verified_at};
   let activation;
   try{activation=activatePendingUserStaffProvisioning(bank,roleAssignment,{userId:currentUser.userId,username:currentUser.username,displayName:currentUser.displayName||currentUser.username})}catch(error){return json({error:error instanceof Error?error.message:"USER provisioning activation failed."},400)}
   if(activation.replayed)return json({ok:true,replayed:true,version:Number(row?.version||0),userId:activation.user.userId,username:activation.user.username,enabled:true,yardRoleId:roleAssignment.yardRoleId});
   if(!activation.auditEvent)return json({error:"Activation audit event is missing."},500);
   if(!Number.isInteger(Number(body.version))||Number(body.version)!==Number(row?.version||0))return json({error:"Central USER directory changed. Refresh before activation."},409);
   const {data:commit,error:commitError}=await db.rpc("downtime_central_commit_identity_event",{
     p_expected_version:Number(body.version),
     p_payload:activation.payload,
     p_actor_username:currentUser.username,
     p_action:activation.auditEvent.action,
     p_details:activation.auditEvent
   });
   if(commitError||!commit)return json({error:commitError?.message?.includes("VERSION_CONFLICT")?"Central USER directory changed. Refresh before activation.":"USER activation commit failed."},409);
   return json({ok:true,replayed:false,version:Number(commit.version),userId:activation.user.userId,username:activation.user.username,enabled:true,yardRoleId:roleAssignment.yardRoleId});
 }
 if(action==="user-staff-remove"){
   // Permanent removal of one USER is a destructive identity lifecycle action: like the
   // existing user-delete it is limited to ROOTS authority (DEV, DEV1 or ADMIN).
   if(!isPermanentDeleteRoot)return json({error:"Only a ROOTS authority (DEV, DEV1 or ADMIN) may permanently remove a USER."},403);
   const userId=String(body.userId||"");
   if(!/^[0-9a-f-]{36}$/i.test(userId))return json({error:"Immutable USER ID required."},400);
   if(!row||!Number.isInteger(Number(row.version)))return json({error:"Central USER directory version is unavailable."},503);
   if(!Number.isInteger(Number(body.version))||Number(body.version)!==Number(row.version))return json({error:"Central USER directory changed. Refresh and retry the removal."},409);
   const [{data:targetRoots,error:targetRootsError},{data:devBootstrap,error:devBootstrapError}]=await Promise.all([
     db.from("downtime_roots_assignments").select("roots_class,status").eq("user_id",userId).maybeSingle(),
     db.from("downtime_roots_bootstrap").select("user_id").eq("singleton",true).maybeSingle()
   ]);
   if(targetRootsError||devBootstrapError)return json({error:"Protected ROOTS registry is unavailable."},503);
   let removal;
   try{
     removal=buildUserStaffRemoval(bank,{
       userId,username:String(body.username||""),confirmation:String(body.confirmation||""),staffConfirmation:String(body.staffConfirmation||""),
       devUserId:devBootstrap?.user_id||null,rootsActive:targetRoots?.status==="ACTIVE",
       actor:{userId:currentUser.userId,username:currentUser.username,displayName:currentUser.displayName||currentUser.username}
     },new Date().toISOString());
   }catch(error){return json({error:error instanceof Error?error.message:"USER removal request is invalid."},400)}
   let staffPhotos={bucketObjectsRemoved:0,githubOriginalDeleted:false};
   if(removal.staffName){
     try{staffPhotos=await deleteStaffPhotoObjects(db,removal.staffPhoto)}
     catch(error){return json({error:error instanceof Error?error.message:"Staff photo could not be deleted. USER and linked STAFF were not removed."},503)}
   }
   const {data:commit,error:commitError}=await db.rpc("downtime_user_staff_remove",{
     p_expected_version:Number(body.version),
     p_payload:removal.payload,
     p_user_id:removal.user.userId,
     p_username:removal.user.username,
     p_actor_user_id:currentUser.userId,
     p_actor_username:currentUser.username,
     p_actor_display_name:currentUser.displayName||currentUser.username,
     p_details:removal.auditEvent
   });
   if(commitError||!commit)return json({error:commitError?.message?.includes("VERSION_CONFLICT")?"Central USER directory changed. Refresh and retry the removal.":commitError?.message||"USER removal commit failed."},409);
   return json({ok:true,version:Number(commit.version),username:removal.user.username,userId:removal.user.userId,staffName:removal.staffName,staffOutcome:removal.staffOutcome,staffPhotoObjectRemoved:staffPhotos.bucketObjectsRemoved,staffGithubOriginalDeleted:staffPhotos.githubOriginalDeleted,revokedSessions:Number(commit.revokedSessions||0),revokedRoleAssignments:Number(commit.revokedRoleAssignments||0)});
 }
  if(action==="staff-remove"){
    // Permanent deletion of one STAFF profile: ROOTS-only (DEV, DEV1 or ADMIN), no archiving.
    // The linked-USER, station-lock and typed-confirmation guards live in
    // buildStaffRemoval; the locked-daily-operator guard needs the register,
    // so it is checked here before the payload is built.
    if(!isPermanentDeleteRoot)return json({error:"Only a ROOTS authority (DEV, DEV1 or ADMIN) may permanently delete a STAFF profile."},403);
    const staffName=String(body.staffName||"").trim();
    if(!staffName)return json({error:"STAFF name is required."},400);
    if(!row||!Number.isInteger(Number(row.version)))return json({error:"Central STAFF directory version is unavailable."},503);
    if(!Number.isInteger(Number(body.version))||Number(body.version)!==Number(row.version))return json({error:"Central STAFF directory changed. Refresh and retry the removal."},409);
    const {data:lockedOperator,error:lockedOperatorError}=await db.from("downtime_daily_operator_assignments").select("duty_date,operator_name").eq("operator_name",staffName).eq("is_locked",true).maybeSingle();
    if(lockedOperatorError)return json({error:"Daily operator register is unavailable."},503);
    if(lockedOperator)return json({error:"This staff member is the locked daily operator for "+lockedOperator.duty_date+". Unlock or reassign the daily operator first."},409);
    let removal;
    try{
      removal=buildStaffRemoval(bank,{staffName,confirmation:String(body.confirmation||""),actor:{userId:currentUser.userId,username:currentUser.username,displayName:currentUser.displayName||currentUser.username}},new Date().toISOString());
    }catch(error){return json({error:error instanceof Error?error.message:"STAFF removal request is invalid."},400)}
    let staffPhotos;
    try{staffPhotos=await deleteStaffPhotoObjects(db,removal.photo)}
    catch(error){return json({error:error instanceof Error?error.message:"Staff photo could not be deleted. STAFF profile was not deleted."},503)}
    // Audit event in the same shape AND vocabulary as the proven save-settings
    // caller (lines ~986-992): details carry staffName plus before/after
    // snapshots (after is null for a deletion), not a nested copy of the whole
    // audit event, and the action is one of the five actions save-settings
    // ever sends (staff-created / staff-archived / staff-restored /
    // staff-updated / staff-roles-updated). The RPC validates the action and
    // rejects anything else with "Staff audit event action is invalid":
    // buildStaffRemoval's STAFF_PERMANENTLY_REMOVED is not in that set, which
    // is why the 3 Dec 2026 live delete failed after PR #25 fixed the details
    // shape. Save-settings itself encodes a removed profile (before set,
    // after null) as "staff-updated", so that is the action a permanent
    // deletion must use here. The builder's own action is left untouched — it
    // is a domain event, not this RPC's vocabulary — only the value sent to
    // this RPC changes.
    const removedProfile=bank.staff.profiles[removal.staffName]||{};
    const removedBefore={onSiteRole:String(removedProfile.onSiteRole||""),status:String(removedProfile.status||"ACTIVE"),onSite:removedProfile.onSite!==false,station:String(removedProfile.station??removedProfile.assignedStation??""),stationLocked:removedProfile.stationLocked===true};
    const {data:commit,error:commitError}=await db.rpc("downtime_commit_central_bank",{p_expected_version:Number(body.version),p_payload:removal.payload,p_username:currentUser.username,p_audit_details:{staff:true},p_staff_audit_events:[{action:"staff-updated",details:{staffName:removal.staffName,before:removedBefore,after:null,actorUserId:removal.auditEvent.actorUserId,actorUsername:removal.auditEvent.actorUsername}}]});
    // Surface the real RPC error instead of discarding it: user-staff-remove
    // already does this (commitError?.message || "USER removal commit failed."),
    // and the generic text hid the reason this commit failed.
    if(commitError||!commit)return json({error:commitError?.message?.includes("VERSION_CONFLICT")?"Central STAFF directory changed. Refresh and retry the removal.":commitError?.message||"STAFF removal commit failed."},409);
    return json({ok:true,version:Number(commit.version),staffName:removal.staffName,staffId:removal.staffId,staffPhotoObjectRemoved:staffPhotos.bucketObjectsRemoved,staffGithubOriginalDeleted:staffPhotos.githubOriginalDeleted});
  }

 // Bulletin Board pins (company-bound, top-level bank.bulletin.pins).
 // Commit via direct conditional update, as staff-save does: the
 // downtime_commit_central_bank RPC carries staff-shaped audit events only.
 const bulletinPins=():any[]=>Array.isArray(bank.bulletin?.pins)?bank.bulletin.pins.slice():[];
 const bulletinPinShape=(pin:any)=>({id:String(pin?.id||""),type:String(pin?.type||""),title:String(pin?.title||""),body:String(pin?.body||""),author:String(pin?.author||""),authorUserId:String(pin?.authorUserId||""),createdAt:String(pin?.createdAt||""),pinned:pin?.pinned===true,status:String(pin?.status||"OPEN"),approvedBy:pin?.approvedBy?String(pin.approvedBy):null,approvedAt:pin?.approvedAt?String(pin.approvedAt):null});
 const commitBulletinPins=async(pins:any[],actionName:string,details:any)=>{
   bank.bulletin={pins:pins.map(bulletinPinShape)};
   const {data:write,error}=await db.from("downtime_central_bank").update({payload:bank,version:(row?.version||0)+1,updated_at:new Date().toISOString()}).eq("id",1).eq("version",Number(body.version)).select("id").maybeSingle();
   if(error||!write)return json({error:"Bulletin changed in another session. Refresh and try again."},409);
   await db.from("downtime_central_audit").insert({username:currentUser.username,action:actionName,details});
   return json({ok:true,version:(row?.version||0)+1,pins:bank.bulletin.pins});
 };
 const bulletinVersionCheck=()=>{
   if(!row||!Number.isInteger(Number(row.version)))return json({error:"Central data bank version is unavailable."},503);
   if(!Number.isInteger(Number(body.version))||Number(body.version)!==Number(row.version))return json({error:"Bulletin changed in another session. Refresh and try again."},409);
   return null;
 };
 if(action==="bulletin-add"){
   if(!priv.canAddBulletin)return json({error:"Bulletin Board INPUT permission is required to add a pin."},403);
   const type=String(body.type||"").toUpperCase();
   if(!["IDEA","REMINDER","MESSAGE","PURCHASE"].includes(type))return json({error:"Pin type must be IDEA, REMINDER, MESSAGE or PURCHASE."},400);
   const title=String(body.title||"").trim(),pinBody=String(body.body||"").trim();
   if(!title||title.length>80||!pinBody||pinBody.length>500)return json({error:"Pin title (1-80 characters) and message (1-500 characters) are required."},400);
   const versionError=bulletinVersionCheck();if(versionError)return versionError;
   const pins=bulletinPins();
   if(pins.length>=200)return json({error:"The bulletin board is full (200 pins). Remove a pin before adding another."},409);
   const pin={id:crypto.randomUUID(),type,title,body:pinBody,author:String(currentUser.displayName||currentUser.username||""),authorUserId:String(currentUser.userId||""),createdAt:new Date().toISOString(),pinned:false,status:type==="PURCHASE"?"PENDING":"OPEN",approvedBy:null,approvedAt:null};
   pins.push(pin);
   return commitBulletinPins(pins,"bulletin-add",{pinId:pin.id,type,title});
 }
 if(action==="bulletin-pin"){
   if(!priv.canManageBulletin)return json({error:"Bulletin Board MANAGE permission is required to pin or unpin."},403);
   const pinId=String(body.pinId||"");
   const pins=bulletinPins();const pin=pins.find((p:any)=>String(p?.id)===pinId);
   if(!pin)return json({error:"Pin not found. Refresh and try again."},404);
   const versionError=bulletinVersionCheck();if(versionError)return versionError;
   pin.pinned=body.pinned===true;
   return commitBulletinPins(pins,"bulletin-pin",{pinId,pinned:pin.pinned});
 }
 if(action==="bulletin-remove"){
   if(!priv.canManageBulletin)return json({error:"Bulletin Board MANAGE permission is required to remove a pin."},403);
   const pinId=String(body.pinId||"");
   const pins=bulletinPins();const index=pins.findIndex((p:any)=>String(p?.id)===pinId);
   if(index<0)return json({error:"Pin not found. Refresh and try again."},404);
   const versionError=bulletinVersionCheck();if(versionError)return versionError;
   const removed=pins.splice(index,1)[0];
   return commitBulletinPins(pins,"bulletin-remove",{pinId, title:String(removed?.title||"")});
 }
 if(action==="bulletin-approve"){
   if(!priv.canApproveBulletin)return json({error:"Bulletin Board MANAGE permission is required to approve a purchase request."},403);
   const pinId=String(body.pinId||"");
   const pins=bulletinPins();const pin=pins.find((p:any)=>String(p?.id)===pinId);
   if(!pin)return json({error:"Pin not found. Refresh and try again."},404);
   if(String(pin.type||"").toUpperCase()!=="PURCHASE")return json({error:"Only purchase requests can be approved."},400);
   if(String(pin.status||"").toUpperCase()!=="PENDING")return json({error:"This purchase request has already been approved."},409);
   const versionError=bulletinVersionCheck();if(versionError)return versionError;
   pin.status="APPROVED";pin.approvedBy=String(currentUser.displayName||currentUser.username||"");pin.approvedAt=new Date().toISOString();
   return commitBulletinPins(pins,"bulletin-approve",{pinId, title:String(pin.title||"")});
 }
 // SKIPS + BOOKING (company-bound, top-level bank.skips / bank.bookings).
 // Count-based model (4 Dec 2026 correction): no individual skip records
 // and no skip numbering. Skips are inventory COUNTS by size + type;
 // Available = owned - outOfService - active bookings (BOOKED/ON_HIRE)
 // for that size+type. BOOKING keeps its own customer list, separate from
 // every other module. Commit via direct conditional update, as staff-save
 // and bulletin do: the downtime_commit RPC carries staff-shaped audit
 // events only. No new RPC or table. No price field exists anywhere in v1.
 // __SKIPS_BOOKING_PURE_BEGIN__
 const skipsTodayISO=()=>new Date().toISOString().slice(0,10);
 const skipsIsDate=(value)=>typeof value==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(value)&&!Number.isNaN(Date.parse(value+"T00:00:00Z"));
 const skipsAddDays=(dateStr,days)=>{const d=new Date(dateStr+"T00:00:00Z");d.setUTCDate(d.getUTCDate()+days);return d.toISOString().slice(0,10);};
 const skipsDaysBetween=(fromStr,toStr)=>Math.round((Date.parse(toStr+"T00:00:00Z")-Date.parse(fromStr+"T00:00:00Z"))/86400000);
 const skipsErr=(message,status)=>Object.assign(new Error(message),{status:status||400});
 // OVERDUE is derived, never stored: ON_HIRE past its hire end date, or
 // BOOKED past its delivery date and past its end date.
 const skipsOverdueInfo=(booking,todayStr)=>{const status=String(booking&&booking.status||"").toUpperCase();const end=String(booking&&booking.hireEndDate||"");
  if(!skipsIsDate(end))return {overdue:false,daysOverdue:0};
  const onHire=status==="ON_HIRE";
  const bookedPastDelivery=status==="BOOKED"&&skipsIsDate(String(booking.deliveryDate||""))&&String(booking.deliveryDate)<=todayStr;
  if(!onHire&&!bookedPastDelivery)return {overdue:false,daysOverdue:0};
  const days=skipsDaysBetween(end,todayStr);
  return days>0?{overdue:true,daysOverdue:days}:{overdue:false,daysOverdue:0};};
 const skipsActiveCount=(bookings,type,size)=>(bookings||[]).filter((bk)=>String(bk&&bk.type||"")===String(type)&&Number(bk&&bk.sizeYards)===Number(size)&&(String(bk.status)==="BOOKED"||String(bk.status)==="ON_HIRE")).length;
 const skipsActiveCountForType=(bookings,type)=>(bookings||[]).filter((bk)=>String(bk&&bk.type||"")===String(type)&&(String(bk.status)==="BOOKED"||String(bk.status)==="ON_HIRE")).length;
 const skipsActiveCountForSize=(bookings,size)=>(bookings||[]).filter((bk)=>Number(bk&&bk.sizeYards)===Number(size)&&(String(bk.status)==="BOOKED"||String(bk.status)==="ON_HIRE")).length;
 const skipsFindRow=(inventory,type,size)=>{const r=(inventory||[]).find((x)=>String(x&&x.type||"")===String(type)&&Number(x&&x.sizeYards)===Number(size));return r||null;};
 const skipsAvailable=(inventory,bookings,type,size)=>{const row=skipsFindRow(inventory,type,size);const owned=row?Number(row.owned)||0:0;const out=row?Number(row.outOfService)||0:0;return owned-out-skipsActiveCount(bookings,type,size);};
 // Server-enforced RENTED redaction: a SKIPS-only reader gets size/type +
 // dates only — no customer id/name, no address, no phone, no email, no
 // waste type, no instructions, no site name.
 const redactBookingsForSkips=(bookings)=>(bookings||[]).map((bk)=>({id:bk.id,sizeYards:bk.sizeYards,type:bk.type,deliveryDate:bk.deliveryDate,hireEndDate:bk.hireEndDate,status:bk.status,deliveredDate:bk.deliveredDate||null,collectedDate:bk.collectedDate||null,exchangeFromBookingId:bk.exchangeFromBookingId||null,exchangeToBookingId:bk.exchangeToBookingId||null,createdAt:bk.createdAt,updatedAt:bk.updatedAt,createdBy:bk.createdBy,updatedBy:bk.updatedBy}));
 const skipsInventoryRowShape=(row)=>({type:String(row?.type||""),sizeYards:Number(row?.sizeYards)||0,owned:Math.max(0,Number(row?.owned)||0),outOfService:Math.max(0,Number(row?.outOfService)||0)});
 const skipsCustomerShape=(c)=>({id:String(c?.id||""),name:String(c?.name||""),customerType:String(c?.customerType||"domestic"),address:String(c?.address||""),phone:String(c?.phone||""),email:String(c?.email||""),createdAt:String(c?.createdAt||""),createdBy:String(c?.createdBy||"")});
 const skipsBookingShape=(bk)=>({id:String(bk?.id||""),sizeYards:Number(bk?.sizeYards)||0,type:String(bk?.type||""),customerId:String(bk?.customerId||""),customerName:String(bk?.customerName||""),customerType:String(bk?.customerType||"domestic"),address:String(bk?.address||""),wasteType:bk?.wasteType?String(bk.wasteType):null,deliveryDate:String(bk?.deliveryDate||""),hireEndDate:String(bk?.hireEndDate||""),phone:String(bk?.phone||""),email:String(bk?.email||""),deliveryInstructions:bk?.deliveryInstructions&&typeof bk.deliveryInstructions==="object"?{accessRestrictions:String(bk.deliveryInstructions.accessRestrictions||""),accessInstructions:String(bk.deliveryInstructions.accessInstructions||""),deliveryLocation:String(bk.deliveryInstructions.deliveryLocation||"")}:null,placementInstructions:String(bk?.placementInstructions||""),siteName:bk?.siteName?String(bk.siteName):null,status:String(bk?.status||"BOOKED"),deliveredDate:bk?.deliveredDate?String(bk.deliveredDate):null,collectedDate:bk?.collectedDate?String(bk.collectedDate):null,cancelledReason:bk?.cancelledReason?String(bk.cancelledReason):null,damagedOnReturn:bk?.damagedOnReturn===true,exchangeFromBookingId:bk?.exchangeFromBookingId?String(bk.exchangeFromBookingId):null,exchangeToBookingId:bk?.exchangeToBookingId?String(bk.exchangeToBookingId):null,createdAt:String(bk?.createdAt||""),updatedAt:String(bk?.updatedAt||""),createdBy:String(bk?.createdBy||""),updatedBy:String(bk?.updatedBy||"")});
 const skipsValidateSizeType=(settings,type,size)=>{
  const t=String(type||"");
  if(!(settings.types||[]).includes(t))throw skipsErr("Skip type must be one of the preset types.",400);
  const n=Number(size);
  if(!(settings.sizes||[]).includes(n))throw skipsErr("Skip size must be one of the preset sizes.",400);
  return {type:t,sizeYards:n};};
 const skipsValidateDates=(deliveryDate,hireEndDate,todayStr,isManage,alreadyOnHire)=>{
  if(!skipsIsDate(deliveryDate)||!skipsIsDate(hireEndDate))throw skipsErr("Delivery date and hire end date must both be valid dates.",400);
  if(skipsDaysBetween(deliveryDate,hireEndDate)<1)throw skipsErr("End date must be after delivery date.",400);
  if(alreadyOnHire)return;
  if(deliveryDate>=todayStr)return;
  if(isManage&&skipsDaysBetween(deliveryDate,todayStr)<=7)return;
  if(isManage)throw skipsErr("Delivery date can be backdated by up to 7 days.",400);
  throw skipsErr("Delivery date cannot be in the past.",400);};
 const skipsValidateCustomerFields=(input)=>{
  const name=String(input.name||"").trim();
  if(!name||name.length>120)throw skipsErr("Customer name is required (120 characters or fewer).",400);
  const customerType=String(input.customerType||"").toLowerCase();
  if(customerType!=="domestic"&&customerType!=="commercial")throw skipsErr("Customer type must be domestic or commercial.",400);
  const address=String(input.address||"").trim();
  if(!address||address.length>300)throw skipsErr("Customer address is required (300 characters or fewer).",400);
  const phone=String(input.phone||"").trim();
  if(!phone||phone.length>30)throw skipsErr("Customer phone number is required (30 characters or fewer).",400);
  const email=String(input.email||"").trim();
  if(!email||email.length>120||!/.+@.+\..+/.test(email))throw skipsErr("A valid customer email address is required.",400);
  return {name,customerType,address,phone,email};};
 const skipsValidateContactOverride=(customer,input)=>{
  const address=input.address!==undefined?String(input.address).trim():String(customer.address||"");
  const phone=input.phone!==undefined?String(input.phone).trim():String(customer.phone||"");
  const email=input.email!==undefined?String(input.email).trim():String(customer.email||"");
  if(!address||address.length>300)throw skipsErr("Address is required (300 characters or fewer).",400);
  if(!phone||phone.length>30)throw skipsErr("Phone number is required (30 characters or fewer).",400);
  if(!email||email.length>120||!/.+@.+\..+/.test(email))throw skipsErr("A valid email address is required.",400);
  return {address,phone,email};};
 const skipsValidateBookingFields=(input)=>{
  const wasteType=String(input.wasteType||"").trim();
  if(wasteType.length>200)throw skipsErr("Estimated type of waste must be 200 characters or fewer.",400);
  const rawInstructions=input.deliveryInstructions;
  let deliveryInstructions=null;
  if(rawInstructions!==undefined&&rawInstructions!==null){
   if(typeof rawInstructions!=="object"||Array.isArray(rawInstructions))throw skipsErr("Delivery instructions must be an object.",400);
   const accessRestrictions=String(rawInstructions.accessRestrictions||"");
   const accessInstructions=String(rawInstructions.accessInstructions||"");
   const deliveryLocation=String(rawInstructions.deliveryLocation||"");
   if(accessRestrictions.length>300||accessInstructions.length>300||deliveryLocation.length>300)throw skipsErr("Delivery instructions must be 300 characters or fewer each.",400);
   deliveryInstructions={accessRestrictions,accessInstructions,deliveryLocation};
  }
  const placementInstructions=String(input.placementInstructions||"");
  if(placementInstructions.length>500)throw skipsErr("Placement instructions must be 500 characters or fewer.",400);
  const siteName=String(input.siteName||"").trim();
  if(siteName.length>200)throw skipsErr("Site name must be 200 characters or fewer.",400);
  return {wasteType:wasteType||null,deliveryInstructions,placementInstructions,siteName:siteName||null};};
 const applySkipsSettingsAddPreset=(settings,input)=>{
  const kind=String(input.kind||"");
  if(kind==="type"){const value=String(input.value||"").trim();if(!value||value.length>30)throw skipsErr("Type label is required (30 characters or fewer).",400);
   if((settings.types||[]).some((x)=>String(x).toLowerCase()===value.toLowerCase()))throw skipsErr("That type already exists.",409);
   return {settings:{types:[...(settings.types||[]),value],sizes:settings.sizes||[],statsResetAt:settings.statsResetAt||null}};}
  if(kind==="size"){const value=Number(input.value);if(!Number.isInteger(value)||value<1||value>60)throw skipsErr("Size must be a whole number of yards, 1–60.",400);
   if((settings.sizes||[]).includes(value))throw skipsErr("That size already exists.",409);
   return {settings:{types:settings.types||[],sizes:[...(settings.sizes||[]),value],statsResetAt:settings.statsResetAt||null}};}
  throw skipsErr("Preset kind must be type or size.",400);};
 const applySkipsSettingsRemovePreset=(settings,inventory,bookings,input)=>{
  const kind=String(input.kind||"");
  if(kind==="type"){const value=String(input.value||"");
   const row=(inventory||[]).find((r)=>String(r.type)===value&&((Number(r.owned)||0)>0||(Number(r.outOfService)||0)>0));
   if(row)throw skipsErr(value+" is in use — "+(Number(row.owned)||0)+" owned with "+(Number(row.outOfService)||0)+" out of service. Set the inventory to zero first.",409);
   const active=skipsActiveCountForType(bookings,value);
   if(active)throw skipsErr(value+" is used by "+active+" active booking"+(active===1?"":"s")+" — cancel or collect them first.",409);
   return {settings:{types:(settings.types||[]).filter((x)=>String(x)!==value),sizes:settings.sizes||[],statsResetAt:settings.statsResetAt||null}};}
  if(kind==="size"){const value=Number(input.value);
   const row=(inventory||[]).find((r)=>Number(r.sizeYards)===value&&((Number(r.owned)||0)>0||(Number(r.outOfService)||0)>0));
   if(row)throw skipsErr(value+" yard is in use — "+(Number(row.owned)||0)+" owned with "+(Number(row.outOfService)||0)+" out of service. Set the inventory to zero first.",409);
   const active=skipsActiveCountForSize(bookings,value);
   if(active)throw skipsErr(value+" yard is used by "+active+" active booking"+(active===1?"":"s")+" — cancel or collect them first.",409);
   return {settings:{types:settings.types||[],sizes:(settings.sizes||[]).filter((x)=>Number(x)!==value),statsResetAt:settings.statsResetAt||null}};}
  throw skipsErr("Preset kind must be type or size.",400);};
 const applySkipsInventorySet=(inventory,settings,bookings,input,opts)=>{
  const {type,sizeYards}=skipsValidateSizeType(settings,input.type,input.sizeYards);
  const owned=Number(input.owned);
  if(!Number.isInteger(owned)||owned<0)throw skipsErr("Owned must be a whole number of skips, 0 or more.",400);
  const active=skipsActiveCount(bookings,type,sizeYards);
  const existing=skipsFindRow(inventory,type,sizeYards);
  const out=existing?Number(existing.outOfService)||0:0;
  if(owned<active+out)throw skipsErr("Owned cannot be below "+(active+out)+" — "+active+" on hire and "+out+" out of service for "+sizeYards+" yard "+type+".",409);
  const row={type,sizeYards,owned,outOfService:out};
  const next=existing?(inventory||[]).map((r)=>String(r.type)===type&&Number(r.sizeYards)===sizeYards?row:r):[...(inventory||[]),row];
  return {inventory:next,row};};
 const applySkipsInventoryRemove=(inventory,bookings,input)=>{
  const type=String(input.type||"");const size=Number(input.sizeYards);
  const row=skipsFindRow(inventory,type,size);
  if(!row)throw skipsErr("No inventory row for "+size+" yard "+type+".",404);
  const active=skipsActiveCount(bookings,type,size);
  if(active)throw skipsErr(size+" yard "+type+" has "+active+" active booking"+(active===1?"":"s")+" — cancel or collect them first.",409);
  if((Number(row.outOfService)||0)>0)throw skipsErr(size+" yard "+type+" has "+(Number(row.outOfService)||0)+" skip"+(Number(row.outOfService)===1?"":"s")+" out of service — mark them repaired first.",409);
  // DESIGN §1.1: the row's owned count must first be set to 0 — removing a
  // row that still owns units would silently delete owned skips.
  if((Number(row.owned)||0)>0)throw skipsErr(size+" yard "+type+" still has "+(Number(row.owned)||0)+" owned — set owned to 0 first.",409);
  return {inventory:(inventory||[]).filter((r)=>!(String(r.type)===type&&Number(r.sizeYards)===size)),row};};
 const applySkipsMarkRepaired=(inventory,input,opts)=>{
  const type=String(input.type||"");const size=Number(input.sizeYards);
  const row=skipsFindRow(inventory,type,size);
  if(!row)throw skipsErr("No inventory row for "+size+" yard "+type+".",404);
  const out=Number(row.outOfService)||0;
  if(out<=0)throw skipsErr("No "+size+" yard "+type+" skips are marked out of service.",409);
  const next={...row,outOfService:out-1};
  return {inventory:(inventory||[]).map((r)=>String(r.type)===type&&Number(r.sizeYards)===size?next:r),row:next};};
 const applyBookingCreate=(inventory,bookings,customers,settings,input,opts)=>{
  const {type,sizeYards}=skipsValidateSizeType(settings,input.type,input.sizeYards);
  if(skipsAvailable(inventory,bookings,type,sizeYards)<1)throw skipsErr("No "+sizeYards+" yard "+type+" skips available.",409);
  const customerId=String(input.customerId||"").trim();
  let customer=null;let nextCustomers=customers||[];
  if(customerId){
   customer=(customers||[]).find((c)=>String(c&&c.id)===customerId);
   if(!customer)throw skipsErr("Selected customer does not exist.",400);
  }else{
   const fields=skipsValidateCustomerFields(input.newCustomer||{});
   customer={id:opts.newCustomerId,name:fields.name,customerType:fields.customerType,address:fields.address,phone:fields.phone,email:fields.email,createdAt:opts.nowISO,createdBy:opts.username};
   nextCustomers=[...(customers||[]),customer];
  }
  skipsValidateDates(String(input.deliveryDate||""),String(input.hireEndDate||""),opts.today,opts.isManage,false);
  const contact=skipsValidateContactOverride(customer,input);
  // Snapshot rule (DESIGN §1.2): customerName / customerType are REQUIRED
  // booking fields, copied at creation time from what the form sends — the
  // form pre-fills them from the picked customer but they stay editable,
  // so the booking keeps what was typed, not the record. The customer
  // record itself is unchanged. (Assembly fix 5 Dec 2026: the server used
  // to take name/type from the record and silently discard the form's
  // edit.) Omitted values fall back to the record, as the contact
  // override does for address/phone/email.
  const snapName=String(input.customerName||"").trim();
  const snapType=String(input.customerType||"").toLowerCase();
  if(snapName.length>120)throw skipsErr("Customer name is required (120 characters or fewer).",400);
  if(snapType&&snapType!=="domestic"&&snapType!=="commercial")throw skipsErr("Customer type must be domestic or commercial.",400);
  const customerName=snapName||customer.name;
  const customerType=snapType||customer.customerType;
  const fields=skipsValidateBookingFields(input);
  const booking={id:opts.newId,sizeYards,type,customerId:customer.id,customerName:customerName,customerType:customerType,address:contact.address,wasteType:fields.wasteType,deliveryDate:String(input.deliveryDate),hireEndDate:String(input.hireEndDate),phone:contact.phone,email:contact.email,deliveryInstructions:fields.deliveryInstructions,placementInstructions:fields.placementInstructions,siteName:fields.siteName,status:"BOOKED",deliveredDate:null,collectedDate:null,cancelledReason:null,damagedOnReturn:false,exchangeFromBookingId:null,exchangeToBookingId:null,createdAt:opts.nowISO,updatedAt:opts.nowISO,createdBy:opts.username,updatedBy:opts.username};
  return {bookings:[...(bookings||[]),booking],customers:nextCustomers,booking,customer};};
 const applyBookingUpdate=(bookings,input,opts)=>{
  const booking=(bookings||[]).find((bk)=>String(bk&&bk.id)===String(input.bookingId));
  if(!booking)throw skipsErr("Booking not found. Refresh and try again.",404);
  const status=String(booking.status||"").toUpperCase();
  if(status!=="BOOKED"&&status!=="ON_HIRE")throw skipsErr("Only an upcoming or on-hire booking can be edited.",409);
  if(input.sizeYards!==undefined&&Number(input.sizeYards)!==Number(booking.sizeYards))throw skipsErr("A booking's size cannot be changed after creation — cancel it and book again, or exchange it.",400);
  if(input.type!==undefined&&String(input.type)!==String(booking.type))throw skipsErr("A booking's type cannot be changed after creation — cancel it and book again, or exchange it.",400);
  if(input.customerId!==undefined&&String(input.customerId)!==String(booking.customerId))throw skipsErr("A booking's customer cannot be changed after creation.",400);
  if(input.newCustomer!==undefined)throw skipsErr("A booking's customer cannot be changed after creation.",400);
  const deliveryDate=String(input.deliveryDate!==undefined?input.deliveryDate:booking.deliveryDate||"");
  const hireEndDate=String(input.hireEndDate!==undefined?input.hireEndDate:booking.hireEndDate||"");
  skipsValidateDates(deliveryDate,hireEndDate,opts.today,opts.isManage,status==="ON_HIRE");
  const fields=skipsValidateBookingFields({wasteType:input.wasteType!==undefined?input.wasteType:booking.wasteType,deliveryInstructions:input.deliveryInstructions!==undefined?input.deliveryInstructions:booking.deliveryInstructions,placementInstructions:input.placementInstructions!==undefined?input.placementInstructions:booking.placementInstructions,siteName:input.siteName!==undefined?input.siteName:booking.siteName});
  const contact=skipsValidateContactOverride(booking,input);
  const merged={...booking,deliveryDate,hireEndDate,address:contact.address,phone:contact.phone,email:contact.email,wasteType:fields.wasteType,deliveryInstructions:fields.deliveryInstructions,placementInstructions:fields.placementInstructions,siteName:fields.siteName,updatedAt:opts.nowISO,updatedBy:opts.username};
  return {bookings:(bookings||[]).map((bk)=>String(bk.id)===String(booking.id)?merged:bk),booking:merged};};
 const applyBookingMarkDelivered=(bookings,input,opts)=>{
  const booking=(bookings||[]).find((bk)=>String(bk&&bk.id)===String(input.bookingId));
  if(!booking)throw skipsErr("Booking not found. Refresh and try again.",404);
  if(String(booking.status||"").toUpperCase()!=="BOOKED")throw skipsErr("Only an upcoming booking can be marked delivered.",409);
  const next={...booking,status:"ON_HIRE",deliveredDate:opts.today,updatedAt:opts.nowISO,updatedBy:opts.username};
  return {bookings:(bookings||[]).map((bk)=>String(bk.id)===String(booking.id)?next:bk),booking:next};};
 const applyBookingMarkCollected=(inventory,bookings,input,opts)=>{
  const booking=(bookings||[]).find((bk)=>String(bk&&bk.id)===String(input.bookingId));
  if(!booking)throw skipsErr("Booking not found. Refresh and try again.",404);
  // ON_HIRE collects; a BOOKED booking collects only once its delivery date
  // has passed (DESIGN §4.3: the skip was never delivered — completing it
  // directly is allowed, sparingly). An upcoming BOOKED booking cannot be
  // collected — it must be delivered or cancelled first.
  const status=String(booking.status||"").toUpperCase();
  const pastDelivery=status==="BOOKED"&&skipsIsDate(String(booking.deliveryDate||""))&&String(booking.deliveryDate)<=opts.today;
  if(status!=="ON_HIRE"&&!pastDelivery)throw skipsErr("Only an on-hire booking can be collected.",409);
  const damaged=input.damaged===true;
  const nextBooking={...booking,status:"COMPLETED",collectedDate:opts.today,damagedOnReturn:damaged,updatedAt:opts.nowISO,updatedBy:opts.username};
  let nextInventory=inventory||[];let row=null;
  if(damaged){
   row=skipsFindRow(inventory,booking.type,booking.sizeYards);
   if(!row)throw skipsErr("Inventory row for "+booking.sizeYards+" yard "+booking.type+" is missing — the damaged skip cannot be recorded.",409);
   const nextRow={...row,outOfService:(Number(row.outOfService)||0)+1};
   nextInventory=(inventory||[]).map((r)=>String(r.type)===String(row.type)&&Number(r.sizeYards)===Number(row.sizeYards)?nextRow:r);
   row=nextRow;
  }
  return {inventory:nextInventory,bookings:(bookings||[]).map((bk)=>String(bk.id)===String(booking.id)?nextBooking:bk),booking:nextBooking,row};};
 const applyBookingCancel=(bookings,input,opts)=>{
  const booking=(bookings||[]).find((bk)=>String(bk&&bk.id)===String(input.bookingId));
  if(!booking)throw skipsErr("Booking not found. Refresh and try again.",404);
  if(String(booking.status||"").toUpperCase()!=="BOOKED")throw skipsErr("Only an upcoming booking can be cancelled — an on-hire skip must be collected.",409);
  const reason=String(input.reason||"").trim();
  if(!reason||reason.length>300)throw skipsErr("Type a reason for cancelling (300 characters or fewer).",400);
  const nextBooking={...booking,status:"CANCELLED",cancelledReason:reason,updatedAt:opts.nowISO,updatedBy:opts.username};
  return {bookings:(bookings||[]).map((bk)=>String(bk.id)===String(booking.id)?nextBooking:bk),booking:nextBooking};};
 const applyBookingExchange=(inventory,bookings,settings,input,opts)=>{
  const oldBooking=(bookings||[]).find((bk)=>String(bk&&bk.id)===String(input.bookingId));
  if(!oldBooking)throw skipsErr("Booking not found. Refresh and try again.",404);
  if(String(oldBooking.status||"").toUpperCase()!=="ON_HIRE")throw skipsErr("Only an on-hire booking can be exchanged.",409);
  const {type,sizeYards}=skipsValidateSizeType(settings,input.type,input.sizeYards);
  const deliveryDate=String(input.deliveryDate||opts.today);
  const hireEndDate=String(input.hireEndDate||skipsAddDays(deliveryDate,14));
  skipsValidateDates(deliveryDate,hireEndDate,opts.today,opts.isManage,false);
  // Availability is judged on the post-exchange set: the old booking
  // completes in this same write, so it no longer counts as active.
  const others=(bookings||[]).filter((bk)=>String(bk.id)!==String(oldBooking.id));
  if(skipsAvailable(inventory,others,type,sizeYards)<1)throw skipsErr("No "+sizeYards+" yard "+type+" skips available.",409);
  const fields=skipsValidateBookingFields({wasteType:input.wasteType!==undefined?input.wasteType:oldBooking.wasteType,deliveryInstructions:input.deliveryInstructions!==undefined?input.deliveryInstructions:oldBooking.deliveryInstructions,placementInstructions:input.placementInstructions!==undefined?input.placementInstructions:oldBooking.placementInstructions,siteName:input.siteName!==undefined?input.siteName:oldBooking.siteName});
  const contact=skipsValidateContactOverride(oldBooking,input);
  const damaged=input.damaged===true;
  const newBooking={id:opts.newId,sizeYards,type,customerId:oldBooking.customerId,customerName:oldBooking.customerName,customerType:oldBooking.customerType,address:contact.address,wasteType:fields.wasteType,deliveryDate,hireEndDate,phone:contact.phone,email:contact.email,deliveryInstructions:fields.deliveryInstructions,placementInstructions:fields.placementInstructions,siteName:fields.siteName,status:"BOOKED",deliveredDate:null,collectedDate:null,cancelledReason:null,damagedOnReturn:false,exchangeFromBookingId:oldBooking.id,exchangeToBookingId:null,createdAt:opts.nowISO,updatedAt:opts.nowISO,createdBy:opts.username,updatedBy:opts.username};
  const oldDone={...oldBooking,status:"COMPLETED",collectedDate:opts.today,damagedOnReturn:damaged,exchangeToBookingId:newBooking.id,updatedAt:opts.nowISO,updatedBy:opts.username};
  let nextInventory=inventory||[];let row=null;
  if(damaged){
   row=skipsFindRow(inventory,oldBooking.type,oldBooking.sizeYards);
   if(!row)throw skipsErr("Inventory row for "+oldBooking.sizeYards+" yard "+oldBooking.type+" is missing — the damaged skip cannot be recorded.",409);
   const nextRow={...row,outOfService:(Number(row.outOfService)||0)+1};
   nextInventory=(inventory||[]).map((r)=>String(r.type)===String(row.type)&&Number(r.sizeYards)===Number(row.sizeYards)?nextRow:r);
   row=nextRow;
  }
  const nextBookings=(bookings||[]).map((bk)=>String(bk.id)===String(oldBooking.id)?oldDone:bk).concat([newBooking]);
  return {inventory:nextInventory,bookings:nextBookings,oldBooking:oldDone,newBooking};};
 const applyBookingDelete=(bookings,input)=>{
  const booking=(bookings||[]).find((bk)=>String(bk&&bk.id)===String(input.bookingId));
  if(!booking)throw skipsErr("Booking not found. Refresh and try again.",404);
  const status=String(booking.status||"").toUpperCase();
  if(status!=="COMPLETED"&&status!=="CANCELLED")throw skipsErr("Only a past (completed or cancelled) booking can be permanently removed — an active booking can never be removed.",409);
  const confirmation=String(input.confirmation||"");
  if(confirmation!==String(booking.customerName||""))throw skipsErr("Type the customer name "+String(booking.customerName||"")+" exactly to confirm the permanent removal.",400);
  // The customer record is NOT deleted. If the deleted booking was part
  // of an exchange pair, clear the exchange reference on the counterpart
  // booking so no link dangles (the counterpart booking itself stays).
  const next=(bookings||[]).filter((bk)=>String(bk.id)!==String(booking.id)).map((bk)=>{
   const copy={...bk};
   if(String(copy.exchangeFromBookingId||"")===String(booking.id))copy.exchangeFromBookingId=null;
   if(String(copy.exchangeToBookingId||"")===String(booking.id))copy.exchangeToBookingId=null;
   return copy;});
  return {bookings:next,booking};};
 // __SKIPS_BOOKING_PURE_END__
 const commitSkipsBookings=async(actionName:string,details:any,conflictLabel:string,extra?:any)=>{
   bank.skips={inventory:bank.skips.inventory.map(skipsInventoryRowShape),settings:bank.skips.settings};
   bank.bookings={bookings:bank.bookings.bookings.map(skipsBookingShape),customers:bank.bookings.customers.map(skipsCustomerShape)};
   const {data:write,error}=await db.from("downtime_central_bank").update({payload:bank,version:(row?.version||0)+1,updated_at:new Date().toISOString()}).eq("id",1).eq("version",Number(body.version)).select("id").maybeSingle();
   if(error||!write)return json({error:conflictLabel+" changed in another session. Refresh and try again."},409);
   await db.from("downtime_central_audit").insert({username:currentUser.username,action:actionName,details});
   return json({ok:true,version:(row?.version||0)+1,inventory:bank.skips.inventory,settings:bank.skips.settings,bookings:bank.bookings.bookings,customers:bank.bookings.customers,...(extra||{})});
 };
 const skipsBookingsVersionCheck=(conflictLabel:string)=>{
   if(!row||!Number.isInteger(Number(row.version)))return json({error:"Central data bank version is unavailable."},503);
   if(!Number.isInteger(Number(body.version))||Number(body.version)!==Number(row.version))return json({error:conflictLabel+" changed in another session. Refresh and try again."},409);
   return null;
 };
 const skipsToday=()=>skipsTodayISO();
 const skipsActor=()=>String(currentUser.username||"");
 if(action==="skips-settings-add-preset"){
   if(!priv.canManageSkips)return json({error:"SKIP MANAGEMENT MANAGE permission is required to change skip presets."},403);
   const versionError=skipsBookingsVersionCheck("Skip Management");if(versionError)return versionError;
   try{
     const result=applySkipsSettingsAddPreset(bank.skips.settings,body);
     bank.skips={inventory:bank.skips.inventory,settings:result.settings};
     return commitSkipsBookings("skips-settings-add-preset",{kind:String(body.kind||""),value:String(body.value??"")},"Skip Management");
   }catch(error){return json({error:error instanceof Error?error.message:"Preset could not be added."},(error as any)?.status||400);}
 }
 if(action==="skips-settings-remove-preset"){
   if(!priv.canManageSkips)return json({error:"SKIP MANAGEMENT MANAGE permission is required to change skip presets."},403);
   const versionError=skipsBookingsVersionCheck("Skip Management");if(versionError)return versionError;
   try{
     const result=applySkipsSettingsRemovePreset(bank.skips.settings,bank.skips.inventory,bank.bookings.bookings,body);
     bank.skips={inventory:bank.skips.inventory,settings:result.settings};
     return commitSkipsBookings("skips-settings-remove-preset",{kind:String(body.kind||""),value:String(body.value??"")},"Skip Management");
   }catch(error){return json({error:error instanceof Error?error.message:"Preset could not be removed."},(error as any)?.status||400);}
 }
 if(action==="skips-stats-reset"){
   if(!priv.canManageSkips)return json({error:"SKIP MANAGEMENT MANAGE permission is required to reset booking statistics."},403);
   const versionError=skipsBookingsVersionCheck("Skip Management");if(versionError)return versionError;
   const nowISO=new Date().toISOString();
   bank.skips={inventory:bank.skips.inventory,settings:{...(bank.skips.settings||{}),types:bank.skips.settings?.types||[],sizes:bank.skips.settings?.sizes||[],statsResetAt:nowISO}};
   return commitSkipsBookings("skips-stats-reset",{statsResetAt:nowISO},"Skip Management",{statsResetAt:nowISO});
 }
 if(action==="skips-inventory-set"){
   if(!priv.canManageSkips)return json({error:"SKIP MANAGEMENT MANAGE permission is required to set skip inventory."},403);
   const versionError=skipsBookingsVersionCheck("Skip Management");if(versionError)return versionError;
   try{
     const result=applySkipsInventorySet(bank.skips.inventory,bank.skips.settings,bank.bookings.bookings,body,{});
     bank.skips={inventory:result.inventory,settings:bank.skips.settings};
     return commitSkipsBookings("skips-inventory-set",{type:result.row.type,sizeYards:result.row.sizeYards,owned:result.row.owned},"Skip Management",{row:result.row});
   }catch(error){return json({error:error instanceof Error?error.message:"Inventory could not be set."},(error as any)?.status||400);}
 }
 if(action==="skips-inventory-remove"){
   if(!priv.canManageSkips)return json({error:"SKIP MANAGEMENT MANAGE permission is required to remove skip inventory."},403);
   const versionError=skipsBookingsVersionCheck("Skip Management");if(versionError)return versionError;
   try{
     const result=applySkipsInventoryRemove(bank.skips.inventory,bank.bookings.bookings,body);
     bank.skips={inventory:result.inventory,settings:bank.skips.settings};
     return commitSkipsBookings("skips-inventory-remove",{type:result.row.type,sizeYards:result.row.sizeYards},"Skip Management",{row:result.row});
   }catch(error){return json({error:error instanceof Error?error.message:"Inventory could not be removed."},(error as any)?.status||400);}
 }
 if(action==="skips-mark-repaired"){
   if(!priv.canEditSkips&&!priv.canManageSkips)return json({error:"SKIP MANAGEMENT EDIT permission is required to mark a skip repaired."},403);
   const versionError=skipsBookingsVersionCheck("Skip Management");if(versionError)return versionError;
   try{
     const result=applySkipsMarkRepaired(bank.skips.inventory,body,{});
     bank.skips={inventory:result.inventory,settings:bank.skips.settings};
     return commitSkipsBookings("skips-mark-repaired",{type:result.row.type,sizeYards:result.row.sizeYards,outOfService:result.row.outOfService},"Skip Management",{row:result.row});
   }catch(error){return json({error:error instanceof Error?error.message:"Skip could not be marked repaired."},(error as any)?.status||400);}
 }
 if(action==="bookings-create"){
   if(!priv.canCreateBooking)return json({error:"BOOKING INPUT permission is required to create a booking."},403);
   const versionError=skipsBookingsVersionCheck("Bookings");if(versionError)return versionError;
   try{
     const result=applyBookingCreate(bank.skips.inventory,bank.bookings.bookings,bank.bookings.customers,bank.skips.settings,body,{today:skipsToday(),isManage:priv.canManageBooking===true,newId:crypto.randomUUID(),newCustomerId:crypto.randomUUID(),nowISO:new Date().toISOString(),username:skipsActor()});
     bank.bookings={bookings:result.bookings,customers:result.customers};
     return commitSkipsBookings("bookings-create",{bookingId:result.booking.id,sizeYards:result.booking.sizeYards,type:result.booking.type,customerId:result.booking.customerId},"Bookings",{booking:result.booking,customer:result.customer});
   }catch(error){return json({error:error instanceof Error?error.message:"Booking could not be created."},(error as any)?.status||400);}
 }
 if(action==="bookings-update"){
   if(!priv.canEditBooking&&!priv.canManageBooking)return json({error:"BOOKING EDIT permission is required to edit a booking."},403);
   const versionError=skipsBookingsVersionCheck("Bookings");if(versionError)return versionError;
   try{
     const result=applyBookingUpdate(bank.bookings.bookings,body,{today:skipsToday(),isManage:priv.canManageBooking===true,nowISO:new Date().toISOString(),username:skipsActor()});
     bank.bookings={bookings:result.bookings,customers:bank.bookings.customers};
     return commitSkipsBookings("bookings-update",{bookingId:result.booking.id},"Bookings",{booking:result.booking});
   }catch(error){return json({error:error instanceof Error?error.message:"Booking could not be updated."},(error as any)?.status||400);}
 }
 if(action==="bookings-mark-delivered"){
   if(!priv.canCreateBooking)return json({error:"BOOKING INPUT permission is required to mark a booking delivered."},403);
   const versionError=skipsBookingsVersionCheck("Bookings");if(versionError)return versionError;
   try{
     const result=applyBookingMarkDelivered(bank.bookings.bookings,body,{today:skipsToday(),nowISO:new Date().toISOString(),username:skipsActor()});
     bank.bookings={bookings:result.bookings,customers:bank.bookings.customers};
     return commitSkipsBookings("bookings-mark-delivered",{bookingId:result.booking.id},"Bookings",{booking:result.booking});
   }catch(error){return json({error:error instanceof Error?error.message:"Booking could not be marked delivered."},(error as any)?.status||400);}
 }
 if(action==="bookings-mark-collected"){
   if(!priv.canCreateBooking)return json({error:"BOOKING INPUT permission is required to mark a booking collected."},403);
   const versionError=skipsBookingsVersionCheck("Bookings");if(versionError)return versionError;
   try{
     const result=applyBookingMarkCollected(bank.skips.inventory,bank.bookings.bookings,body,{today:skipsToday(),nowISO:new Date().toISOString(),username:skipsActor()});
     bank.skips={inventory:result.inventory,settings:bank.skips.settings};
     bank.bookings={bookings:result.bookings,customers:bank.bookings.customers};
     return commitSkipsBookings("bookings-mark-collected",{bookingId:result.booking.id,sizeYards:result.booking.sizeYards,type:result.booking.type,damaged:body.damaged===true},"Bookings",{booking:result.booking,row:result.row});
   }catch(error){return json({error:error instanceof Error?error.message:"Booking could not be collected."},(error as any)?.status||400);}
 }
 if(action==="bookings-cancel"){
   if(!priv.canEditBooking&&!priv.canManageBooking)return json({error:"BOOKING EDIT permission is required to cancel a booking."},403);
   const versionError=skipsBookingsVersionCheck("Bookings");if(versionError)return versionError;
   try{
     const result=applyBookingCancel(bank.bookings.bookings,body,{nowISO:new Date().toISOString(),username:skipsActor()});
     bank.bookings={bookings:result.bookings,customers:bank.bookings.customers};
     return commitSkipsBookings("bookings-cancel",{bookingId:result.booking.id},"Bookings",{booking:result.booking});
   }catch(error){return json({error:error instanceof Error?error.message:"Booking could not be cancelled."},(error as any)?.status||400);}
 }
 if(action==="bookings-exchange"){
   if(!priv.canEditBooking&&!priv.canManageBooking)return json({error:"BOOKING EDIT permission is required to exchange a booking."},403);
   const versionError=skipsBookingsVersionCheck("Bookings");if(versionError)return versionError;
   try{
     const result=applyBookingExchange(bank.skips.inventory,bank.bookings.bookings,bank.skips.settings,body,{today:skipsToday(),isManage:priv.canManageBooking===true,newId:crypto.randomUUID(),nowISO:new Date().toISOString(),username:skipsActor()});
     bank.skips={inventory:result.inventory,settings:bank.skips.settings};
     bank.bookings={bookings:result.bookings,customers:bank.bookings.customers};
     return commitSkipsBookings("bookings-exchange",{bookingId:result.oldBooking.id,newBookingId:result.newBooking.id,oldSizeYards:result.oldBooking.sizeYards,oldType:result.oldBooking.type,newSizeYards:result.newBooking.sizeYards,newType:result.newBooking.type},"Bookings",{booking:result.newBooking,oldBooking:result.oldBooking});
   }catch(error){return json({error:error instanceof Error?error.message:"Booking could not be exchanged."},(error as any)?.status||400);}
 }
 if(action==="bookings-delete"){
   if(!priv.canManageBooking)return json({error:"BOOKING MANAGE permission is required to permanently remove a booking."},403);
   const versionError=skipsBookingsVersionCheck("Bookings");if(versionError)return versionError;
   try{
     const result=applyBookingDelete(bank.bookings.bookings,body);
     bank.bookings={bookings:result.bookings,customers:bank.bookings.customers};
     return commitSkipsBookings("bookings-delete",{bookingId:result.booking.id,customerName:result.booking.customerName,sizeYards:result.booking.sizeYards,type:result.booking.type},"Bookings",{deletedBookingId:result.booking.id});
   }catch(error){return json({error:error instanceof Error?error.message:"Booking could not be removed."},(error as any)?.status||400);}
 }
 // VEHICLE MANAGEMENT (company-bound, top-level bank.vehicles).
 // Round 2 (5 Dec 2026 23:44 GMT): Brand/Type/Size from user-filled
 // presets in bank.vehicles.presets (start empty; validation mirrors
 // SKIP MANAGEMENT preset validation, legacy values grandfathered on
 // edit), Availability as boolean onRoad (legacy free text read as
 // off-road only when it contains "off"), mileage on the vehicle
 // updated by weekly readings, Assigned driver from the STAFF database
 // (staffId + name snapshot; minimal id+name list to Vehicles viewers
 // in get-state). Commit via direct conditional update, as
 // skips/bookings and bulletin do.
 // Round 3 (6 Dec 2026): optional MOT date on the vehicle (motDate),
 // validated as a date, kept through create/update, and shaped into
 // get-state like the other vehicle fields. Expiry/flag logic lives in
 // the client (motDate + 1 calendar year); the server stores the date.
 // __VEHICLES_PURE_BEGIN__
 const vehErr=(message,status)=>Object.assign(new Error(message),{status:status||400});
 const vehText=(value,label,max,required)=>{
   const text=String(value??"").trim();
   if(required&&!text)throw vehErr(label+" is required.",400);
   if(text.length>max)throw vehErr(label+" must be "+max+" characters or fewer.",400);
   return text;};
 const vehDate=(value,label,required)=>{
   const text=String(value??"").trim();
   if(!text){if(required)throw vehErr(label+" is required.",400);return "";}
   if(!skipsIsDate(text))throw vehErr(label+" must be a valid date.",400);
   return text;};
 const vehOnRoad=(v)=>typeof v?.onRoad==="boolean"?v.onRoad:!String(v?.availability||"").toLowerCase().includes("off");
 const vehVehicleShape=(v)=>({id:String(v?.id||""),brand:String(v?.brand||""),reg:String(v?.reg||""),type:String(v?.type||""),size:String(v?.size||""),motDate:String(v?.motDate||""),assignedDriver:String(v?.assignedDriver||""),assignedDriverStaffId:String(v?.assignedDriverStaffId||""),onRoad:vehOnRoad(v),availability:vehOnRoad(v)?"On road":"Off road",mileage:v?.mileage===null||v?.mileage===undefined||v?.mileage===""?null:(Number.isFinite(Number(v.mileage))?Number(v.mileage):null),createdAt:String(v?.createdAt||""),updatedAt:String(v?.updatedAt||""),createdBy:String(v?.createdBy||""),updatedBy:String(v?.updatedBy||"")});
 const vehAssignmentShape=(r)=>({id:String(r?.id||""),vehicleId:String(r?.vehicleId||""),vehicleLabel:String(r?.vehicleLabel||""),driver:String(r?.driver||""),date:String(r?.date||""),notes:String(r?.notes||""),createdAt:String(r?.createdAt||""),createdBy:String(r?.createdBy||"")});
 const vehInspectionShape=(r)=>({id:String(r?.id||""),vehicleId:String(r?.vehicleId||""),vehicleLabel:String(r?.vehicleLabel||""),name:String(r?.name||""),date:String(r?.date||""),dueDate:String(r?.dueDate||""),notes:String(r?.notes||""),createdAt:String(r?.createdAt||""),createdBy:String(r?.createdBy||"")});
 const vehMileageShape=(r)=>({id:String(r?.id||""),vehicleId:String(r?.vehicleId||""),vehicleLabel:String(r?.vehicleLabel||""),driver:String(r?.driver||""),weekStarting:String(r?.weekStarting||""),mileage:Number(r?.mileage)||0,enteredBy:String(r?.enteredBy||""),enteredByName:String(r?.enteredByName||""),createdAt:String(r?.createdAt||"")});
 const vehPresetsShape=(presets)=>({brands:Array.isArray(presets?.brands)?presets.brands.map((x)=>String(x)):[],types:Array.isArray(presets?.types)?presets.types.map((x)=>String(x)):[],sizes:Array.isArray(presets?.sizes)?presets.sizes.map((x)=>String(x)):[]});
 const vehDataShape=(data)=>({vehicles:(data?.vehicles||[]).map(vehVehicleShape),assignments:(data?.assignments||[]).map(vehAssignmentShape),inspections:(data?.inspections||[]).map(vehInspectionShape),mileage:(data?.mileage||[]).map(vehMileageShape),presets:vehPresetsShape(data?.presets)});
 const vehPresetValue=(presets,listName,value,label,max,required,existingValue)=>{
   const text=vehText(value,label,max,required);
   if(!text)return "";
   if((presets?.[listName]||[]).includes(text))return text;
   // Legacy free-text value already on the vehicle stays valid on edit,
   // so editing never loses it (mirrors the client keeping it selectable).
   if(existingValue!==undefined&&text===String(existingValue||""))return text;
   throw vehErr(label+" must be one of the preset "+listName+".",400);};
 const vehDriverFields=(input,drivers,existing)=>{
   const staffId=String(input.assignedDriverStaffId||"").trim();
   if(staffId){
     const driver=(drivers||[]).find((d)=>String(d.id)===staffId);
     if(!driver)throw vehErr("Assigned driver must be selected from the STAFF database.",400);
     return {assignedDriver:String(driver.name),assignedDriverStaffId:String(driver.id)};
   }
   const legacy=vehText(input.assignedDriver,"Assigned driver",80,false);
   if(legacy&&existing&&legacy===String(existing.assignedDriver||""))return {assignedDriver:legacy,assignedDriverStaffId:String(existing.assignedDriverStaffId||"")};
   if(legacy)throw vehErr("Assigned driver must be selected from the STAFF database.",400);
   return {assignedDriver:"",assignedDriverStaffId:""};};
 const vehMileageValue=(value)=>{
   if(value===null||value===undefined||value==="")return null;
   const mileage=Number(value);
   if(!Number.isFinite(mileage)||mileage<0||mileage>9999999)throw vehErr("Mileage must be a number, 0 or more.",400);
   return mileage;};
 const vehVehicleFields=(input,presets,existing,drivers)=>{
   const onRoad=typeof input.onRoad==="boolean"?input.onRoad:input.onRoad!==undefined?input.onRoad==="true":vehOnRoad(input);
   return {
   brand:vehPresetValue(presets,"brands",input.brand,"Brand",80,true,existing?.brand),
   reg:vehText(input.reg,"Reg",20,true),
   type:vehPresetValue(presets,"types",input.type,"Type",80,false,existing?.type),
   size:vehPresetValue(presets,"sizes",input.size,"Size (GVW)",40,false,existing?.size),
   motDate:vehDate(input.motDate,"MOT",false),
   ...vehDriverFields(input,drivers,existing),
   onRoad,availability:onRoad?"On road":"Off road",
   mileage:vehMileageValue(input.mileage)};};
 const vehFindVehicle=(vehicles,vehicleId)=>{
   const vehicle=(vehicles||[]).find((v)=>String(v&&v.id)===String(vehicleId||""));
   if(!vehicle)throw vehErr("Vehicle not found. Refresh and try again.",404);
   return vehicle;};
 const vehLabel=(vehicle)=>String(vehicle.brand||"")+" "+String(vehicle.reg||"");
 const applyVehicleCreate=(data,input,opts)=>{
   const vehicle={id:opts.newId,...vehVehicleFields(input,data.presets,null,opts.drivers),createdAt:opts.nowISO,updatedAt:opts.nowISO,createdBy:opts.username,updatedBy:opts.username};
   return {data:{...data,vehicles:[...(data.vehicles||[]),vehicle]},vehicle};};
 const applyVehicleUpdate=(data,input,opts)=>{
   const existing=vehFindVehicle(data.vehicles,input.vehicleId);
   const vehicle={...existing,...vehVehicleFields(input,data.presets,existing,opts.drivers),updatedAt:opts.nowISO,updatedBy:opts.username};
   return {data:{...data,vehicles:(data.vehicles||[]).map((v)=>String(v.id)===String(existing.id)?vehicle:v)},vehicle};};
 const applyVehicleSetOnRoad=(data,input,opts)=>{
   const existing=vehFindVehicle(data.vehicles,input.vehicleId);
   if(typeof input.onRoad!=="boolean")throw vehErr("On road / off road must be ON or OFF.",400);
   const vehicle={...existing,onRoad:input.onRoad,availability:input.onRoad?"On road":"Off road",updatedAt:opts.nowISO,updatedBy:opts.username};
   return {data:{...data,vehicles:(data.vehicles||[]).map((v)=>String(v.id)===String(existing.id)?vehicle:v)},vehicle};};
 const vehPresetKinds={brand:{list:"brands",field:"brand",label:"Brand",max:80},type:{list:"types",field:"type",label:"Type",max:80},size:{list:"sizes",field:"size",label:"Size",max:40}};
 const applyVehiclePresetAdd=(data,input)=>{
   const config=vehPresetKinds[String(input.kind||"")];
   if(!config)throw vehErr("Preset kind must be brand, type or size.",400);
   const value=vehText(input.value,config.label,config.max,true);
   const presets=vehPresetsShape(data.presets);
   if(presets[config.list].some((x)=>String(x).toLowerCase()===value.toLowerCase()))throw vehErr("That "+config.label.toLowerCase()+" already exists.",409);
   return {data:{...data,presets:{...presets,[config.list]:[...presets[config.list],value]}},kind:String(input.kind),value};};
 const applyVehiclePresetRemove=(data,input)=>{
   const config=vehPresetKinds[String(input.kind||"")];
   if(!config)throw vehErr("Preset kind must be brand, type or size.",400);
   const value=String(input.value||"");
   const used=(data.vehicles||[]).filter((v)=>String(v[config.field]||"")===value).length;
   if(used)throw vehErr(value+" is used by "+used+" vehicle"+(used===1?"":"s")+" — change those vehicles first.",409);
   const presets=vehPresetsShape(data.presets);
   return {data:{...data,presets:{...presets,[config.list]:presets[config.list].filter((x)=>String(x)!==value)}},kind:String(input.kind),value};};
 const applyVehicleDelete=(data,input)=>{
   const vehicle=vehFindVehicle(data.vehicles,input.vehicleId);
   // Assignment/inspection/mileage history stays: each record carries a
   // vehicleLabel snapshot, so it remains readable after the vehicle goes.
   return {data:{...data,vehicles:(data.vehicles||[]).filter((v)=>String(v.id)!==String(vehicle.id))},vehicle};};
 const applyVehicleAssignmentCreate=(data,input,opts)=>{
   const vehicle=vehFindVehicle(data.vehicles,input.vehicleId);
   const record={id:opts.newId,vehicleId:String(vehicle.id),vehicleLabel:vehLabel(vehicle),
     driver:vehText(input.driver,"Driver",80,true),
     date:vehDate(input.date,"Date",true),
     notes:vehText(input.notes,"Notes",300,false),
     createdAt:opts.nowISO,createdBy:opts.username};
   return {data:{...data,assignments:[...(data.assignments||[]),record]},record};};
 const applyVehicleInspectionCreate=(data,input,opts)=>{
   const vehicle=vehFindVehicle(data.vehicles,input.vehicleId);
   const record={id:opts.newId,vehicleId:String(vehicle.id),vehicleLabel:vehLabel(vehicle),
     name:vehText(input.name,"Inspection / document name",120,true),
     date:vehDate(input.date,"Date",false),
     dueDate:vehDate(input.dueDate,"Due date",false),
     notes:vehText(input.notes,"Notes",300,false),
     createdAt:opts.nowISO,createdBy:opts.username};
   return {data:{...data,inspections:[...(data.inspections||[]),record]},record};};
 const applyVehicleMileageCreate=(data,input,opts)=>{
   const vehicle=vehFindVehicle(data.vehicles,input.vehicleId);
   const mileage=Number(input.mileage);
   if(!Number.isFinite(mileage)||mileage<0||mileage>9999999)throw vehErr("Mileage reading must be a number, 0 or more.",400);
   const record={id:opts.newId,vehicleId:String(vehicle.id),vehicleLabel:vehLabel(vehicle),
     driver:vehText(input.driver,"Driver",80,true),
     weekStarting:vehDate(input.weekStarting,"Week starting",true),
     mileage,
     enteredBy:opts.username,enteredByName:opts.displayName,
     createdAt:opts.nowISO};
   const vehicles=(data.vehicles||[]).map((v)=>String(v.id)===String(vehicle.id)?{...v,mileage,updatedAt:opts.nowISO,updatedBy:opts.username}:v);
   return {data:{...data,vehicles,mileage:[...(data.mileage||[]),record]},record};};
 const applyVehicleRecordDelete=(data,listName,input,label)=>{
   const record=(data[listName]||[]).find((r)=>String(r&&r.id)===String(input.recordId||""));
   if(!record)throw vehErr(label+" not found. Refresh and try again.",404);
   return {data:{...data,[listName]:(data[listName]||[]).filter((r)=>String(r.id)!==String(record.id))},record};};
 // __VEHICLES_PURE_END__
 const commitVehicles=async(actionName:string,details:any,extra?:any)=>{
   bank.vehicles=vehDataShape(bank.vehicles);
   const {data:write,error}=await db.from("downtime_central_bank").update({payload:bank,version:(row?.version||0)+1,updated_at:new Date().toISOString()}).eq("id",1).eq("version",Number(body.version)).select("id").maybeSingle();
   if(error||!write)return json({error:"Vehicle Management changed in another session. Refresh and try again."},409);
   await db.from("downtime_central_audit").insert({username:currentUser.username,action:actionName,details});
   return json({ok:true,version:(row?.version||0)+1,vehicleData:bank.vehicles,...(extra||{})});
 };
 const vehiclesVersionCheck=()=>{
   if(!row||!Number.isInteger(Number(row.version)))return json({error:"Central data bank version is unavailable."},503);
   if(!Number.isInteger(Number(body.version))||Number(body.version)!==Number(row.version))return json({error:"Vehicle Management changed in another session. Refresh and try again."},409);
   return null;
 };
 const vehDriverList=()=>{
   const roster=Array.isArray(bank.staff?.roster)?bank.staff.roster:[];
   const profiles=bank.staff?.profiles&&typeof bank.staff.profiles==="object"?bank.staff.profiles:{};
   return roster.map((name:any)=>({id:String(profiles[name]?.staffId||name),name:String(name)}));};
 const vehOpts=()=>({newId:crypto.randomUUID(),nowISO:new Date().toISOString(),username:String(currentUser.username||""),displayName:String(currentUser.displayName||currentUser.username||""),drivers:vehDriverList()});
 if(action==="vehicles-create"){
   if(!priv.canAddVehicles)return json({error:"VEHICLE MANAGEMENT INPUT permission is required to add a vehicle."},403);
   const versionError=vehiclesVersionCheck();if(versionError)return versionError;
   try{
     const result=applyVehicleCreate(bank.vehicles,body,vehOpts());
     bank.vehicles=result.data;
     return commitVehicles("vehicles-create",{vehicleId:result.vehicle.id,reg:result.vehicle.reg},{vehicle:result.vehicle});
   }catch(error){return json({error:error instanceof Error?error.message:"Vehicle could not be added."},(error as any)?.status||400);}
 }
 if(action==="vehicles-update"){
   if(!priv.canEditVehicles&&!priv.canManageVehicles)return json({error:"VEHICLE MANAGEMENT EDIT permission is required to edit a vehicle."},403);
   const versionError=vehiclesVersionCheck();if(versionError)return versionError;
   try{
     const result=applyVehicleUpdate(bank.vehicles,body,vehOpts());
     bank.vehicles=result.data;
     return commitVehicles("vehicles-update",{vehicleId:result.vehicle.id,reg:result.vehicle.reg},{vehicle:result.vehicle});
   }catch(error){return json({error:error instanceof Error?error.message:"Vehicle could not be edited."},(error as any)?.status||400);}
 }
 if(action==="vehicles-delete"){
   if(!priv.canManageVehicles)return json({error:"VEHICLE MANAGEMENT MANAGE permission is required to delete a vehicle."},403);
   const versionError=vehiclesVersionCheck();if(versionError)return versionError;
   try{
     const result=applyVehicleDelete(bank.vehicles,body);
     bank.vehicles=result.data;
     return commitVehicles("vehicles-delete",{vehicleId:result.vehicle.id,reg:result.vehicle.reg},{deletedVehicleId:result.vehicle.id});
   }catch(error){return json({error:error instanceof Error?error.message:"Vehicle could not be deleted."},(error as any)?.status||400);}
 }
 if(action==="vehicles-set-on-road"){
   if(!priv.canEditVehicles&&!priv.canManageVehicles)return json({error:"VEHICLE MANAGEMENT EDIT permission is required to change on road / off road."},403);
   const versionError=vehiclesVersionCheck();if(versionError)return versionError;
   try{
     const result=applyVehicleSetOnRoad(bank.vehicles,body,vehOpts());
     bank.vehicles=result.data;
     return commitVehicles("vehicles-set-on-road",{vehicleId:result.vehicle.id,reg:result.vehicle.reg,onRoad:result.vehicle.onRoad},{vehicle:result.vehicle});
   }catch(error){return json({error:error instanceof Error?error.message:"Vehicle could not be updated."},(error as any)?.status||400);}
 }
 if(action==="vehicles-settings-add-preset"){
   if(!priv.canManageVehicles)return json({error:"VEHICLE MANAGEMENT MANAGE permission is required to change vehicle presets."},403);
   const versionError=vehiclesVersionCheck();if(versionError)return versionError;
   try{
     const result=applyVehiclePresetAdd(bank.vehicles,body);
     bank.vehicles=result.data;
     return commitVehicles("vehicles-settings-add-preset",{kind:result.kind,value:result.value},{});
   }catch(error){return json({error:error instanceof Error?error.message:"Preset could not be added."},(error as any)?.status||400);}
 }
 if(action==="vehicles-settings-remove-preset"){
   if(!priv.canManageVehicles)return json({error:"VEHICLE MANAGEMENT MANAGE permission is required to change vehicle presets."},403);
   const versionError=vehiclesVersionCheck();if(versionError)return versionError;
   try{
     const result=applyVehiclePresetRemove(bank.vehicles,body);
     bank.vehicles=result.data;
     return commitVehicles("vehicles-settings-remove-preset",{kind:result.kind,value:result.value},{});
   }catch(error){return json({error:error instanceof Error?error.message:"Preset could not be removed."},(error as any)?.status||400);}
 }
 if(action==="vehicle-assignments-create"){
   if(!priv.canAddVehicles)return json({error:"VEHICLE MANAGEMENT INPUT permission is required to add an assignment."},403);
   const versionError=vehiclesVersionCheck();if(versionError)return versionError;
   try{
     const result=applyVehicleAssignmentCreate(bank.vehicles,body,vehOpts());
     bank.vehicles=result.data;
     return commitVehicles("vehicle-assignments-create",{recordId:result.record.id,vehicleId:result.record.vehicleId,driver:result.record.driver},{record:result.record});
   }catch(error){return json({error:error instanceof Error?error.message:"Assignment could not be added."},(error as any)?.status||400);}
 }
 if(action==="vehicle-assignments-delete"){
   if(!priv.canManageVehicles)return json({error:"VEHICLE MANAGEMENT MANAGE permission is required to delete an assignment."},403);
   const versionError=vehiclesVersionCheck();if(versionError)return versionError;
   try{
     const result=applyVehicleRecordDelete(bank.vehicles,"assignments",body,"Assignment");
     bank.vehicles=result.data;
     return commitVehicles("vehicle-assignments-delete",{recordId:result.record.id,vehicleId:result.record.vehicleId},{deletedRecordId:result.record.id});
   }catch(error){return json({error:error instanceof Error?error.message:"Assignment could not be deleted."},(error as any)?.status||400);}
 }
 if(action==="vehicle-inspections-create"){
   if(!priv.canAddVehicles)return json({error:"VEHICLE MANAGEMENT INPUT permission is required to add an inspection or document."},403);
   const versionError=vehiclesVersionCheck();if(versionError)return versionError;
   try{
     const result=applyVehicleInspectionCreate(bank.vehicles,body,vehOpts());
     bank.vehicles=result.data;
     return commitVehicles("vehicle-inspections-create",{recordId:result.record.id,vehicleId:result.record.vehicleId,name:result.record.name},{record:result.record});
   }catch(error){return json({error:error instanceof Error?error.message:"Inspection / document could not be added."},(error as any)?.status||400);}
 }
 if(action==="vehicle-inspections-delete"){
   if(!priv.canManageVehicles)return json({error:"VEHICLE MANAGEMENT MANAGE permission is required to delete an inspection or document."},403);
   const versionError=vehiclesVersionCheck();if(versionError)return versionError;
   try{
     const result=applyVehicleRecordDelete(bank.vehicles,"inspections",body,"Inspection / document");
     bank.vehicles=result.data;
     return commitVehicles("vehicle-inspections-delete",{recordId:result.record.id,vehicleId:result.record.vehicleId},{deletedRecordId:result.record.id});
   }catch(error){return json({error:error instanceof Error?error.message:"Inspection / document could not be deleted."},(error as any)?.status||400);}
 }
 if(action==="vehicle-mileage-create"){
   if(!priv.canAddVehicles)return json({error:"VEHICLE MANAGEMENT INPUT permission is required to add a mileage reading."},403);
   const versionError=vehiclesVersionCheck();if(versionError)return versionError;
   try{
     const result=applyVehicleMileageCreate(bank.vehicles,body,vehOpts());
     bank.vehicles=result.data;
     return commitVehicles("vehicle-mileage-create",{recordId:result.record.id,vehicleId:result.record.vehicleId,driver:result.record.driver,weekStarting:result.record.weekStarting},{record:result.record});
   }catch(error){return json({error:error instanceof Error?error.message:"Mileage reading could not be added."},(error as any)?.status||400);}
 }
 if(action==="vehicle-mileage-delete"){
   if(!priv.canManageVehicles)return json({error:"VEHICLE MANAGEMENT MANAGE permission is required to delete a mileage reading."},403);
   const versionError=vehiclesVersionCheck();if(versionError)return versionError;
   try{
     const result=applyVehicleRecordDelete(bank.vehicles,"mileage",body,"Mileage reading");
     bank.vehicles=result.data;
     return commitVehicles("vehicle-mileage-delete",{recordId:result.record.id,vehicleId:result.record.vehicleId},{deletedRecordId:result.record.id});
   }catch(error){return json({error:error instanceof Error?error.message:"Mileage reading could not be deleted."},(error as any)?.status||400);}
 }
 if(action==="identity-reset"){

   if(!isDevRoot)return json({error:"Only the currently authenticated immutable DEV may perform the one-time identity reset."},403);
   if(String(body.confirmation||"")!=="KEEP DEV - CLEAR USERS STAFF PHOTOS")return json({error:"Type KEEP DEV - CLEAR USERS STAFF PHOTOS exactly to confirm the permanent reset."},400);
   const currentDevPin=String(body.currentDevPin||"");
   if(!/^[0-9]{4,8}$/.test(currentDevPin)||!await verifyPin(currentDevPin,currentUser))return json({error:"Current DEV PIN verification failed."},401);
   if(!row||!Number.isInteger(Number(row.version)))return json({error:"Central USER directory version is unavailable."},503);

   // Staff profile photographs live in this dedicated bucket. Operational evidence and report buckets are not touched.
   const listAllStaffPhotoPaths=async(prefix=""):Promise<string[]>=>{
     const paths:string[]=[];
     let offset=0;
     for(;;){
       const {data,error}=await db.storage.bucket("downtime-staff-photos").list(prefix,{limit:1000,offset});
       if(error)throw error;
       const entries=Array.isArray(data)?data:[];
       for(const entry of entries){
         const name=String(entry?.name||"");
         if(!name)continue;
         const path=prefix?prefix+"/"+name:name;
         if(entry.id==null&&entry.metadata==null)paths.push(...await listAllStaffPhotoPaths(path));
         else paths.push(path);
       }
       if(entries.length<1000)break;
       offset+=entries.length;
     }
     return paths;
   };
   let staffPhotoPaths:string[]=[];
   let staffOriginalsDeleted=0;
   try{
     const githubToken=String(Deno.env.get("GITHUB_STAFF_IMAGE_TOKEN")||"");
     const githubHeaders:Record<string,string>={"Accept":"application/vnd.github+json","X-GitHub-Api-Version":"2022-11-28"};
     if(githubToken)githubHeaders.Authorization="Bearer "+githubToken;
     const githubOriginalsApi="https://api.github.com/repos/aka30art/DOWNTIME/contents/assets/staff/originals";
     const listGithubStaffOriginals=async()=>{
       const directoryResponse=await fetch(githubOriginalsApi+"?ref=main",{headers:githubHeaders});
       if(directoryResponse.status===404)return [];
       if(!directoryResponse.ok)throw new Error("GitHub STAFF originals directory lookup failed.");
       const directories=await directoryResponse.json();
       if(!Array.isArray(directories))throw new Error("GitHub STAFF originals directory response is invalid.");
       const originals:{slug:string;sha:string}[]=[];
       for(const directory of directories){
         const slug=String(directory?.name||"");
         if(directory?.type!=="dir"||!/^[a-z0-9]{1,30}$/.test(slug))continue;
         const folderResponse=await fetch(githubOriginalsApi+"/"+encodeURIComponent(slug)+"?ref=main",{headers:githubHeaders});
         if(folderResponse.status===404)continue;
         if(!folderResponse.ok)throw new Error("GitHub STAFF original lookup failed for a photo folder.");
         const folderFiles=await folderResponse.json();
         if(!Array.isArray(folderFiles))throw new Error("GitHub STAFF photo folder response is invalid.");
         const original=folderFiles.find((entry:any)=>entry?.type==="file"&&entry.name==="original.png"&&entry.sha);
         if(original)originals.push({slug,sha:String(original.sha)});
       }
       return originals;
     };
     const githubOriginals=await listGithubStaffOriginals();
     if(githubOriginals.length&&!githubToken)throw new Error("GitHub STAFF original photos exist but the deletion token is not configured.");
     staffPhotoPaths=await listAllStaffPhotoPaths();
     for(const original of githubOriginals){
       const fileApi=githubOriginalsApi+"/"+encodeURIComponent(original.slug)+"/original.png";
       const deleted=await fetch(fileApi,{method:"DELETE",headers:{...githubHeaders,"Content-Type":"application/json"},body:JSON.stringify({message:"Remove STAFF original photo during identity reset: "+original.slug,sha:original.sha,branch:"main"})});
       if(!deleted.ok)throw new Error("GitHub STAFF original photo deletion failed for a photo folder.");
       staffOriginalsDeleted++;
     }
     for(let offset=0;offset<staffPhotoPaths.length;offset+=100){
       const {error}=await db.storage.bucket("downtime-staff-photos").remove(staffPhotoPaths.slice(offset,offset+100));
       if(error)throw error;
     }
     const remainingStorage=await listAllStaffPhotoPaths();
     const remainingGitHub=await listGithubStaffOriginals();
     if(remainingStorage.length||remainingGitHub.length)throw new Error("STAFF photo storage or GitHub originals are not empty after deletion.");
   }catch(error){
     return json({error:error instanceof Error?error.message:"STAFF photo deletion could not be verified. Identity reset was not committed."},503);
   }

   const {data:reset,error:resetError}=await db.rpc("downtime_identity_reset_preserve_dev",{
     p_expected_version:Number(row.version),
     p_actor_user_id:currentUser.userId,
     p_actor_username:currentUser.username,
     p_actor_display_name:currentUser.displayName||currentUser.username,
     p_actor_session_hash:tokenHash
   });
   if(resetError||!reset?.ok)return json({error:resetError?.message?.includes("already been completed")?"The one-time identity reset has already been completed.":resetError?.message?.includes("VERSION_CONFLICT")?"The USER directory changed. Refresh and retry the reset.":resetError?.message||"The identity reset could not be committed. STAFF photos were removed; retry after checking the current state."},409);
   return json({...reset,staffPhotoObjectsRemoved:staffPhotoPaths.length,staffOriginalsDeleted,rootedRoleDefinitions:["DEV1","ADMIN"],devUserIdPreserved:currentUser.userId});
 }
 if(action==="identity-diagnostics"){
   if(!isDevRoot)return json({error:"Identity diagnostics are restricted to immutable DEV."},403);
   const preview=buildIdentityMigrationPreview(bank);
   const {count:resetCount,error:resetStatusError}=await db.from("downtime_identity_reset_runs").select("singleton",{count:"exact",head:true});
   return json({contractVersion:1,centralVersion:Number(row?.version||0),preview,resetCompleted:!resetStatusError&&(resetCount||0)>0,resetStatusAvailable:!resetStatusError});
 }
 if(action==="photo-evidence-context"){
   return json({user:{username:currentUser.username,displayName:currentUser.displayName||currentUser.username},permissions:{canViewDashboards:priv.canViewDashboards===true,canEditTracker:priv.canEditTracker===true,canDeleteRecords:priv.canDeleteRecords===true}});
 }
 if(action==="list-users"){
   const visibleUsers=priv.canManageUsers||priv.canViewUsers?bank.users.filter((u:any)=>u.enabled!==false).map(safeUser):[safeUser(currentUser)];
   return json({users:visibleUsers});
 }
 if(action==="central-admin-state"){
   if(!isCentralBankAccess)return json({error:"Central Data Bank access is restricted to immutable DEV."},403);
   return json({payload:{...bank,users:bank.users.map(safeUser)},version:row?.version||0,updatedAt:row?.updated_at||null,user:safeUser(currentUser)});
 }
  if(typeof action==="string"&&action.startsWith("central-config-")&&!isCentralBankAccess)return json({error:"Central configuration is restricted to immutable DEV."},403);
  if(action==="central-config-state"){
    const {data:configState,error:configError}=await db.from("downtime_central_config_state").select("*").eq("id",1).maybeSingle();
    if(configError||!configState)return json({error:"Configuration control plane is not installed. Apply the Central Data Bank configuration migration first."},503);
    const {data:history,error:historyError}=await db.from("downtime_central_config_history").select("version,parent_version,action,actor,note,created_at,published_at").order("version",{ascending:false}).limit(40);
    if(historyError)return json({error:"Configuration history unavailable"},503);
    const versions=(history||[]).map((item:any)=>({...item,status:Number(item.version)===Number(configState.published_version)?"PUBLISHED":Number(item.version)===Number(configState.draft_version)?"CURRENT DRAFT":"HISTORICAL"}));
    return json({draft:configState.draft_payload,published:configState.published_payload,draftVersion:Number(configState.draft_version),publishedVersion:Number(configState.published_version),nextVersion:Number(configState.next_version),updatedBy:configState.updated_by,updatedAt:configState.updated_at,publishedBy:configState.published_by,publishedAt:configState.published_at,versions,user:safeUser(currentUser)});
  }
  if(action==="central-config-save-draft"){
    const {data:configState,error:configError}=await db.from("downtime_central_config_state").select("*").eq("id",1).maybeSingle();
    if(configError||!configState)return json({error:"Configuration control plane is not installed"},503);
    if(Number(body.draftVersion)!==Number(configState.draft_version)||Number(body.nextVersion)!==Number(configState.next_version))return json({error:"Draft changed in another session. Refresh before saving."},409);
    let config:any;try{config=normalizeCentralConfig(body.config)}catch(error){return json({error:error instanceof Error?error.message:"Invalid configuration"},400)}
    const newVersion=Number(configState.next_version);let note="Draft configuration saved";try{note=configString(body.note||note,"Change note",240)}catch(error){return json({error:error instanceof Error?error.message:"Invalid change note"},400)}
    const {error:historyInsertError}=await db.from("downtime_central_config_history").insert({version:newVersion,payload:config,parent_version:configState.draft_version,action:"draft-save",actor:currentUser.username,note});
    if(historyInsertError)return json({error:"Unable to create configuration version"},409);
    const {data:write,error}=await db.from("downtime_central_config_state").update({draft_payload:config,draft_version:newVersion,next_version:newVersion+1,updated_by:currentUser.username,updated_at:new Date().toISOString()}).eq("id",1).eq("draft_version",Number(body.draftVersion)).eq("next_version",Number(body.nextVersion)).select("id").maybeSingle();
    if(error||!write){await db.from("downtime_central_config_history").delete().eq("version",newVersion);return json({error:"Draft changed in another session. Refresh before saving."},409)}
    await db.from("downtime_central_audit").insert({username:currentUser.username,action:"central-config-draft-save",details:{version:newVersion}});
    return json({ok:true,draftVersion:newVersion,nextVersion:newVersion+1,updatedAt:new Date().toISOString()});
  }
  if(action==="central-config-publish"){
    const {data:configState,error:configError}=await db.from("downtime_central_config_state").select("*").eq("id",1).maybeSingle();
    if(configError||!configState)return json({error:"Configuration control plane is not installed"},503);
    if(Number(body.draftVersion)!==Number(configState.draft_version)||Number(body.publishedVersion)!==Number(configState.published_version))return json({error:"Configuration changed in another session. Refresh before publishing."},409);
    if(Number(configState.draft_version)===Number(configState.published_version))return json({error:"There are no unpublished changes to activate."},409);
    try{normalizeCentralConfig(configState.draft_payload)}catch(error){return json({error:error instanceof Error?error.message:"Draft validation failed"},400)}
    const now=new Date().toISOString();
    const {data:write,error}=await db.from("downtime_central_config_state").update({published_payload:configState.draft_payload,published_version:configState.draft_version,published_by:currentUser.username,published_at:now}).eq("id",1).eq("draft_version",Number(body.draftVersion)).eq("published_version",Number(body.publishedVersion)).select("id").maybeSingle();
    if(error||!write)return json({error:"Configuration changed in another session. Refresh before publishing."},409);
    await db.from("downtime_central_config_history").update({published_at:now}).eq("version",Number(configState.draft_version));
    await db.from("downtime_central_audit").insert({username:currentUser.username,action:"central-config-publish",details:{version:Number(configState.draft_version)}});
    return json({ok:true,publishedVersion:Number(configState.draft_version),publishedAt:now});
  }
  if(action==="central-config-restore-draft"){
    const {data:configState,error:configError}=await db.from("downtime_central_config_state").select("*").eq("id",1).maybeSingle();
    if(configError||!configState)return json({error:"Configuration control plane is not installed"},503);
    if(Number(body.draftVersion)!==Number(configState.draft_version)||Number(body.nextVersion)!==Number(configState.next_version))return json({error:"Draft changed in another session. Refresh before restoring."},409);
    const sourceVersion=Number(body.sourceVersion);
    if(!Number.isSafeInteger(sourceVersion)||sourceVersion<1)return json({error:"Select a valid historical version"},400);
    const {data:source,error:sourceError}=await db.from("downtime_central_config_history").select("payload").eq("version",sourceVersion).maybeSingle();
    if(sourceError||!source)return json({error:"Historical configuration version not found"},404);
    let config:any;try{config=normalizeCentralConfig(source.payload)}catch(error){return json({error:error instanceof Error?error.message:"Historical configuration is invalid"},400)}
    const newVersion=Number(configState.next_version),note="Restored historical version v"+sourceVersion+" as a new draft";
    const {error:historyInsertError}=await db.from("downtime_central_config_history").insert({version:newVersion,payload:config,parent_version:sourceVersion,action:"restore-draft",actor:currentUser.username,note});
    if(historyInsertError)return json({error:"Unable to create restored draft"},409);
    const {data:write,error}=await db.from("downtime_central_config_state").update({draft_payload:config,draft_version:newVersion,next_version:newVersion+1,updated_by:currentUser.username,updated_at:new Date().toISOString()}).eq("id",1).eq("draft_version",Number(body.draftVersion)).eq("next_version",Number(body.nextVersion)).select("id").maybeSingle();
    if(error||!write){await db.from("downtime_central_config_history").delete().eq("version",newVersion);return json({error:"Draft changed in another session. Refresh before restoring."},409)}
    await db.from("downtime_central_audit").insert({username:currentUser.username,action:"central-config-restore-draft",details:{sourceVersion,newVersion}});
    return json({ok:true,draftVersion:newVersion,nextVersion:newVersion+1,sourceVersion});
  }
  const bumpCentralVersion=async()=>{
   const {data:current}=await db.from("downtime_central_bank").select("version").eq("id",1).maybeSingle();
   if(!current)return null;
   const next=Number(current.version||0)+1;
   const {data:updated}=await db.from("downtime_central_bank").update({version:next,updated_at:new Date().toISOString()}).eq("id",1).eq("version",Number(current.version||0)).select("id").maybeSingle();
   return updated?next:null;
 };
 if(action==="daily-operator-list"){
   if(hasCanonicalIdentity&&!isRootAuthority&&!moduleRights.DOWNTIME.view)return json({error:"SCPL VIEW permission is required to read the DOWNTIME daily operator register."},403);
   const fromDate=String(body.fromDate||""),toDate=String(body.toDate||"");
   if(!/^\d{4}-\d{2}-\d{2}$/.test(fromDate)||!/^\d{4}-\d{2}-\d{2}$/.test(toDate)||fromDate>toDate)return json({error:"A valid date range is required"},400);
   const rangeDays=(Date.parse(toDate+"T00:00:00Z")-Date.parse(fromDate+"T00:00:00Z"))/86400000;
   if(!Number.isFinite(rangeDays)||rangeDays>370)return json({error:"Date range cannot exceed 370 days"},400);
   const {data:records,error}=await db.from("downtime_daily_operator_assignments").select("duty_date,operator_name,is_locked,assigned_by,assigned_at,locked_by,locked_at,updated_by,updated_at").gte("duty_date",fromDate).lte("duty_date",toDate).order("duty_date",{ascending:true});
   if(error)return json({error:"Daily operator register is unavailable"},503);
   const {data:history,error:historyError}=await db.from("downtime_daily_operator_audit").select("duty_date,action,operator_name,previous_operator,actor,reason,created_at").gte("duty_date",fromDate).lte("duty_date",toDate).order("created_at",{ascending:false});
   if(historyError)return json({error:"Daily operator audit history is unavailable"},503);
   return json({records:records||[],history:history||[]});
 }
 if(action==="daily-operator-assign"){
   if(!isRootAuthority&&(hasCanonicalIdentity?!moduleRights.DOWNTIME.manage:!["OWNER","DEVACC","ADMIN","SUPERVISOR"].includes(tier)))return json({error:"SCPL MANAGE permission is required to assign or change the DOWNTIME daily operator"},403);
   const dutyDate=String(body.dutyDate||""),requested=String(body.operatorName||"").trim();
   if(!/^\d{4}-\d{2}-\d{2}$/.test(dutyDate)||!Number.isFinite(Date.parse(dutyDate+"T00:00:00Z")))return json({error:"A valid calendar date is required"},400);
   const roster=Array.isArray(bank.staff?.roster)?bank.staff.roster:[];
   const operator=roster.find((name:any)=>String(name).toLocaleLowerCase()===requested.toLocaleLowerCase());
   if(!operator)return json({error:"Select an operator from the current STAFF roster"},400);
   const {data:existing,error:readError}=await db.from("downtime_daily_operator_assignments").select("*").eq("duty_date",dutyDate).maybeSingle();
   if(readError)return json({error:"Unable to read the daily operator record"},503);
   if(existing?.is_locked)return json({error:"This date already has a locked operator. An authorised supervisor must unlock it before replacement."},409);
   const now=new Date().toISOString();
   const record={duty_date:dutyDate,operator_name:operator,is_locked:true,assigned_by:existing?.assigned_by||currentUser.username,assigned_at:existing?.assigned_at||now,locked_by:currentUser.username,locked_at:now,updated_by:currentUser.username,updated_at:now};
   let write:any=null,writeError:any=null;
   if(existing){
     const {data,error}=await db.from("downtime_daily_operator_assignments").update(record).eq("duty_date",dutyDate).eq("is_locked",false).select("duty_date").maybeSingle();
     write=data;writeError=error;
   }else{
     const {data,error}=await db.from("downtime_daily_operator_assignments").insert(record).select("duty_date").maybeSingle();
     write=data;writeError=error;
   }
   if(writeError||!write)return json({error:"The daily operator record changed in another session. Refresh and retry."},409);
   const actionName=existing?"REASSIGNED":"ASSIGNED";
   const {error:auditError}=await db.from("downtime_daily_operator_audit").insert({duty_date:dutyDate,action:actionName,operator_name:operator,previous_operator:existing?.operator_name||null,actor:currentUser.username,reason:String(body.reason||"").trim().slice(0,240)||null});
   if(auditError)return json({error:"Assignment saved but its audit event could not be recorded. Contact an administrator."},503);
   await db.from("downtime_central_audit").insert({username:currentUser.username,action:"daily-operator-"+actionName.toLowerCase(),details:{dutyDate,operatorName:operator,previousOperator:existing?.operator_name||null}});
   const centralVersion=await bumpCentralVersion();
   return json({ok:true,record,centralVersion});
 }
 if(action==="daily-operator-unlock"){
   if(!isRootAuthority&&(hasCanonicalIdentity?!moduleRights.DOWNTIME.manage:!["OWNER","DEVACC","ADMIN","SUPERVISOR"].includes(tier)))return json({error:"SCPL MANAGE permission is required to unlock the DOWNTIME daily operator"},403);
   const dutyDate=String(body.dutyDate||""),reason=String(body.reason||"").trim().slice(0,240);
   if(!/^\d{4}-\d{2}-\d{2}$/.test(dutyDate))return json({error:"A valid calendar date is required"},400);
   if(reason.length<4)return json({error:"Enter a reason for unlocking this daily assignment"},400);
   const {data:existing,error:readError}=await db.from("downtime_daily_operator_assignments").select("*").eq("duty_date",dutyDate).maybeSingle();
   if(readError)return json({error:"Unable to read the daily operator record"},503);
   if(!existing||existing.is_locked!==true)return json({error:"There is no locked operator assignment for this date"},409);
   const now=new Date().toISOString();
   const {data:write,error}=await db.from("downtime_daily_operator_assignments").update({is_locked:false,updated_by:currentUser.username,updated_at:now}).eq("duty_date",dutyDate).eq("is_locked",true).select("duty_date").maybeSingle();
   if(error||!write)return json({error:"The daily operator record changed in another session. Refresh and retry."},409);
   const {error:auditError}=await db.from("downtime_daily_operator_audit").insert({duty_date:dutyDate,action:"UNLOCKED",operator_name:existing.operator_name,previous_operator:existing.operator_name,actor:currentUser.username,reason});
   if(auditError)return json({error:"Record unlocked but its audit event could not be recorded. Contact an administrator."},503);
   await db.from("downtime_central_audit").insert({username:currentUser.username,action:"daily-operator-unlock",details:{dutyDate,operatorName:existing.operator_name,reason}});
   const centralVersion=await bumpCentralVersion();
   return json({ok:true,dutyDate,isLocked:false,updatedBy:currentUser.username,updatedAt:now,centralVersion});
 }
 if(action==="get-state"){const publicBank={...bank,users:priv.canManageUsers||priv.canViewUsers?bank.users.map(safeUser):[safeUser(currentUser)]};const restrictedData={...(publicBank.appData||{})};if(!priv.canDeleteRecords&&priv.canViewDashboards)restrictedData.weeks=addStableRecordIds(restrictedData.weeks||{});if(!priv.canViewStaff&&!priv.canManageStaff&&!priv.canManageAssignments){publicBank.staff={roster:[],profiles:{}};delete restrictedData.staffRoster;delete restrictedData.operatorProfiles;}else if(!priv.canViewStaff&&!priv.canManageStaff&&priv.canManageAssignments){const assignmentProfiles=publicBank.staff?.profiles||{};const minimalProfiles=Object.fromEntries(Object.entries(assignmentProfiles).map(([name,profile]:any)=>[name,{name,onSite:profile?.onSite!==false,station:String(profile?.station||profile?.assignedStation||"").slice(0,100)}]));publicBank.staff={roster:publicBank.staff?.roster||[],profiles:minimalProfiles};restrictedData.staffRoster=publicBank.staff.roster;restrictedData.operatorProfiles=minimalProfiles;}if(!priv.canViewAssignments&&!priv.canManageAssignments){delete restrictedData.assignments;if(restrictedData.weeks){for(const weekData of Object.values(restrictedData.weeks) as any[]){for(const dayData of (weekData?.days||[])){delete dayData.operator;}}}if(priv.canViewStaff||priv.canManageStaff){const hideAssignments=(profiles:any)=>Object.fromEntries(Object.entries(profiles||{}).map(([name,profile]:any)=>{const clean={...profile};delete clean.station;delete clean.assignedStation;return [name,clean]}));publicBank.staff={...publicBank.staff,profiles:hideAssignments(publicBank.staff?.profiles)};restrictedData.operatorProfiles=hideAssignments(restrictedData.operatorProfiles);}}if(!priv.canViewDashboards){delete restrictedData.weeks;delete restrictedData.quickReasons;delete restrictedData.archive;}if(!(priv.canViewAreaPresets||priv.canManageAreaPresets||priv.canManageSettings))delete restrictedData.areas;if(!(priv.canViewReasonPresets||priv.canManageReasonPresets||priv.canAddDowntimeReasons||priv.canManageSettings))delete restrictedData.reasons;if(!(priv.canViewShiftSchedule||priv.canManageShiftSchedule||priv.canManageSettings)){delete restrictedData.shiftSchedule;delete restrictedData.shiftPresets;}if(!(priv.canViewDailyTasks||priv.canManageDailyTasks||priv.canManageSettings))delete restrictedData.dailyTaskPresets;if(!(priv.canViewStations||priv.canViewAssignments||priv.canManageAssignments||priv.canManageSettings))delete restrictedData.stationConfig;if(!priv.canViewReports)delete restrictedData.archive;if(hasCanonicalIdentity&&!isRootAuthority&&!moduleRights.DOWNTIME.view){const staffOnly:any={};for(const field of ["staffRoster","operatorProfiles","staffRoles","stationConfig"])if(Object.prototype.hasOwnProperty.call(restrictedData,field))staffOnly[field]=restrictedData[field];for(const field of Object.keys(restrictedData))delete restrictedData[field];Object.assign(restrictedData,staffOnly);}if(!priv.canViewBulletin)delete publicBank.bulletin;
if(!priv.canViewSkips)delete publicBank.skips;
if(!priv.canViewBooking&&!priv.canViewSkips)delete publicBank.bookings;
else if(!priv.canViewBooking&&publicBank.bookings&&Array.isArray(publicBank.bookings.bookings))publicBank.bookings={bookings:redactBookingsForSkips(publicBank.bookings.bookings)};
if(!priv.canViewVehicles){delete publicBank.vehicles;delete publicBank.vehicleDrivers;}
else{publicBank.vehicles=vehDataShape(bank.vehicles);publicBank.vehicleDrivers=vehDriverList();}
publicBank.appData=restrictedData;publicBank.statsSource={weeks:priv.canViewDashboards?(restrictedData.weeks||{}):{}};const {data:dailyOperators,error:dailyOperatorError}=await db.from("downtime_daily_operator_assignments").select("duty_date,operator_name,is_locked,assigned_by,assigned_at,locked_by,locked_at,updated_by,updated_at").order("duty_date",{ascending:false}).limit(400);if(dailyOperatorError)return json({error:"Daily operator register is unavailable"},503);const scopedDailyOperators=hasCanonicalIdentity&&!isRootAuthority&&!moduleRights.DOWNTIME.view?[]:(dailyOperators||[]);publicBank.dailyOperators=scopedDailyOperators;return json({payload:publicBank,dailyOperators:scopedDailyOperators,user:safeUser({...currentUser,rootsAuthority,yardRolePermissions:resolvedYardRole?.departments||null}),version:row?.version||0,updatedAt:row?.updated_at});}
 if(action==="save-state"){
   if(!priv.canEditTracker)return json({error:"Permission denied"},403);
   const incoming=body?.appData;if(!incoming||typeof incoming!=="object"||Array.isArray(incoming))return json({error:"appData required"},400);
   const nextAppData={...incoming};
   if(Object.prototype.hasOwnProperty.call(bank.appData||{},"stationConfig"))nextAppData.stationConfig=bank.appData.stationConfig;else delete nextAppData.stationConfig;
   const oldWeeks=bank.appData?.weeks||{};
   const submittedWeeks=incoming.weeks&&typeof incoming.weeks==="object"?incoming.weeks:{};
   const canonicalScpl=hasCanonicalIdentity&&!isRootAuthority;
   const scplRights=resolvedYardRole?.departments?.SCPL||null;
   const keyForEntry=(entry:any,index:number)=> {
     const id=typeof entry?.recordId==="string"?entry.recordId:"";
     return id&&!id.startsWith("legacy-")?"id:"+id:"position:"+index;
   };
   const entryValue=(entry:any)=>{
     const value={...(entry||{})};delete value.recordId;
     return JSON.stringify(value);
   };
   if(canonicalScpl){
     const canView=scplRights?.view===true;
     const canEnter=scplRights?.enter===true;
     const canEdit=scplRights?.edit===true;
     const canManage=scplRights?.manage===true;
     if(canView){
       const weekKeys=new Set([...Object.keys(oldWeeks),...Object.keys(submittedWeeks)]);
       for(const weekKey of weekKeys){
         const oldDays=Array.isArray(oldWeeks[weekKey]?.days)?oldWeeks[weekKey].days:[];
         const newDays=Array.isArray(submittedWeeks[weekKey]?.days)?submittedWeeks[weekKey].days:[];
         const dayCount=Math.max(oldDays.length,newDays.length);
         for(let dayIndex=0;dayIndex<dayCount;dayIndex++){
           const oldEntries=Array.isArray(oldDays[dayIndex]?.entries)?oldDays[dayIndex].entries:[];
           const newEntries=Array.isArray(newDays[dayIndex]?.entries)?newDays[dayIndex].entries:[];
           const oldMap=new Map(oldEntries.map((entry:any,index:number)=>[keyForEntry(entry,index),entry]));
           const newMap=new Map(newEntries.map((entry:any,index:number)=>[keyForEntry(entry,index),entry]));
           for(const [key,newEntry] of newMap){
             if(!oldMap.has(key)&&!canEnter)return json({error:"SCPL INPUT permission is required to add DOWNTIME records."},403);
             if(oldMap.has(key)&&entryValue(oldMap.get(key))!==entryValue(newEntry)&&!canEdit)
               return json({error:"SCPL EDIT permission is required to change DOWNTIME records."},403);
           }
           for(const key of oldMap.keys()){
             if(!newMap.has(key)&&!canManage)return json({error:"SCPL MANAGE permission is required to remove DOWNTIME records."},403);
           }
         }
       }
     }else{
       // Without VIEW, treat omitted records as concealed rather than deleted.
       // Explicit record IDs can still be edited; new IDs can be entered. Existing
       // operational data is merged back from the authoritative server snapshot.
       if(!canEnter&&!canEdit&&!canManage)return json({error:"No Management operational-record write permission is assigned."},403);
       const mergedWeeks=structuredClone(oldWeeks);
       for(const [weekKey,submittedWeek] of Object.entries(submittedWeeks) as [string,any][]){
         const submittedDays=Array.isArray(submittedWeek?.days)?submittedWeek.days:[];
         const mergedWeek:any=mergedWeeks[weekKey]||{days:[]};
         mergedWeek.days=Array.isArray(mergedWeek.days)?mergedWeek.days:[];
         for(let dayIndex=0;dayIndex<submittedDays.length;dayIndex++){
           const submittedDay=submittedDays[dayIndex]||{};
           const submittedEntries=Array.isArray(submittedDay.entries)?submittedDay.entries:[];
           if(!submittedEntries.length)continue;
           const mergedDay:any=mergedWeek.days[dayIndex]||{date:submittedDay.date||null,entries:[]};
           mergedDay.entries=Array.isArray(mergedDay.entries)?mergedDay.entries:[];
           for(const [entryIndex,submittedEntry] of submittedEntries.entries()){
             const key=keyForEntry(submittedEntry,entryIndex);
             const existingIndex=mergedDay.entries.findIndex((entry:any,index:number)=>keyForEntry(entry,index)===key);
             if(existingIndex>=0){
               if(entryValue(mergedDay.entries[existingIndex])!==entryValue(submittedEntry)){
                 if(!canEdit)return json({error:"SCPL EDIT permission is required to change DOWNTIME records."},403);
                 mergedDay.entries[existingIndex]={...submittedEntry,recordId:mergedDay.entries[existingIndex].recordId||submittedEntry.recordId||crypto.randomUUID()};
               }
             }else{
               if(!canEnter)return json({error:"SCPL INPUT permission is required to add DOWNTIME records."},403);
               mergedDay.entries.push({...submittedEntry,recordId:submittedEntry.recordId||crypto.randomUUID()});
             }
           }
           mergedWeek.days[dayIndex]=mergedDay;
         }
         mergedWeeks[weekKey]=mergedWeek;
       }
       nextAppData.weeks=mergedWeeks;
     }
     // The Management WORKSITE ROLE is not an editor for global application settings.
     nextAppData.areas=bank.appData?.areas||[];
     nextAppData.reasons=bank.appData?.reasons||[];
     if(bank.appData&&"areaReasons" in bank.appData)nextAppData.areaReasons=bank.appData.areaReasons;else delete nextAppData.areaReasons;
     nextAppData.shiftSchedule=bank.appData?.shiftSchedule||{};
     nextAppData.shiftPresets=bank.appData?.shiftPresets||[];
     nextAppData.dailyTaskPresets=bank.appData?.dailyTaskPresets||[];
     nextAppData.stationConfig=bank.appData?.stationConfig||[];
     nextAppData.staffRoster=bank.appData?.staffRoster||bank.staff?.roster||[];
     nextAppData.operatorProfiles=bank.appData?.operatorProfiles||bank.staff?.profiles||{};
     nextAppData.archive=bank.appData?.archive||[];
   }else if(!priv.canDeleteRecords){
     for(const [weekKey,oldWeek] of Object.entries(oldWeeks) as [string,any][]){
       const newWeek=(submittedWeeks as any)[weekKey];
       const oldDays=Array.isArray(oldWeek?.days)?oldWeek.days:[];
       const newDays=Array.isArray(newWeek?.days)?newWeek.days:[];
       for(let dayIndex=0;dayIndex<oldDays.length;dayIndex++){
         const oldEntries=Array.isArray(oldDays[dayIndex]?.entries)?oldDays[dayIndex].entries:[];
         const newEntries=Array.isArray(newDays[dayIndex]?.entries)?newDays[dayIndex].entries:[];
         for(let entryIndex=0;entryIndex<oldEntries.length;entryIndex++){
           const entry=oldEntries[entryIndex]||{},recordId=typeof entry.recordId==="string"&&entry.recordId?entry.recordId:`legacy-${weekKey}-${dayIndex}-${entryIndex}`;
           if(!newEntries.some((candidate:any)=>candidate?.recordId===recordId))return json({error:"This tier cannot delete operational records. Refresh and retain the original record."},403);
         }
       }
     }
     const oldArchive=Array.isArray(bank.appData?.archive)?bank.appData.archive:[];
     const newArchive=Array.isArray(incoming.archive)?incoming.archive:[];
     if(newArchive.length<oldArchive.length)return json({error:"This tier cannot delete archived records."},403);
   }
   if(!priv.canManageSettings){
     if("areas" in (bank.appData||{}))nextAppData.areas=bank.appData.areas;
     if(Array.isArray(bank.appData?.dailyTaskPresets))nextAppData.dailyTaskPresets=bank.appData.dailyTaskPresets;else delete nextAppData.dailyTaskPresets;
     if("shiftSchedule" in (bank.appData||{}))nextAppData.shiftSchedule=bank.appData.shiftSchedule;else delete nextAppData.shiftSchedule;
     if("shiftPresets" in (bank.appData||{}))nextAppData.shiftPresets=bank.appData.shiftPresets;else delete nextAppData.shiftPresets;
     delete nextAppData.quickReasons;delete nextAppData.recentReasons;
     // Per part/area reason presets change only through save-settings.
     if(bank.appData&&"areaReasons" in bank.appData)nextAppData.areaReasons=bank.appData.areaReasons;else delete nextAppData.areaReasons;
     for(const field of ["reasons"]){
       if(!priv.canAddDowntimeReasons){if(field in (bank.appData||{}))nextAppData[field]=bank.appData[field];continue;}
       const existing=Array.isArray(bank.appData?.[field])?bank.appData[field]:[];
       const incomingValues=Array.isArray(incoming[field])?incoming[field]:existing;
       const additions=incomingValues.filter((value:any)=>typeof value==="string"&&value.trim()&&!existing.some((old:any)=>String(old).trim().toLowerCase()===value.trim().toLowerCase()));
       nextAppData[field]=[...existing,...additions].slice(0,250);
     }
   }
   {
     const currentProfiles=bank.staff?.profiles||bank.appData?.operatorProfiles||{};
     const incomingProfiles=structuredClone(nextAppData.operatorProfiles||{});
     const savedProfiles=priv.canManageStaff?incomingProfiles:structuredClone(currentProfiles||{});
     if(priv.canManageStaff){
       for(const [name,profile] of Object.entries(currentProfiles) as [string,any][]){
         if((profile as any)?.linkedUserId&&!Object.prototype.hasOwnProperty.call(incomingProfiles,name))return json({error:"Linked STAFF profiles cannot be removed through tracker saves. Archive the STAFF profile instead."},409);
       }
       const incomingRoster=Array.isArray(nextAppData.staffRoster)?nextAppData.staffRoster:[];
       for(const [name,profile] of Object.entries(currentProfiles) as [string,any][]){
         if((profile as any)?.linkedUserId&&String((profile as any)?.status||"").toUpperCase()!=="PROVISIONING"&&!incomingRoster.includes(name))return json({error:"Linked STAFF roster entries cannot be removed through tracker saves."},409);
       }
       for(const [name,profile] of Object.entries(incomingProfiles) as [string,any][]){
         const existing=(currentProfiles as any)[name];
         if(!existing&&profile&&typeof profile==="object"&&("staffId" in profile||"linkedUserId" in profile))return json({error:"Tracker saves cannot create STAFF identity links."},400);
       }
     }
     for(const [name,incomingProfile] of Object.entries(incomingProfiles) as [string,any][]){
       if(!Object.prototype.hasOwnProperty.call(currentProfiles,name)||!incomingProfile||typeof incomingProfile!=="object"||Array.isArray(incomingProfile))continue;
       const existing={...(currentProfiles as any)[name]};
       const merged=priv.canManageStaff?{...incomingProfile}:{...existing};
       for(const field of ["staffId","linkedUserId"]){if(Object.prototype.hasOwnProperty.call(existing,field))merged[field]=existing[field];else delete merged[field]}
       // Assignment metadata and its lock can only be changed by the Staff Settings save-settings route.
       if(existing.stationLocked===true||!priv.canManageAssignments){
         if("station" in existing)merged.station=existing.station;else delete merged.station;
         if("assignedStation" in existing)merged.assignedStation=existing.assignedStation;else delete merged.assignedStation;
       }
       if("stationLocked" in existing)merged.stationLocked=existing.stationLocked===true;else delete merged.stationLocked;
       savedProfiles[name]=merged;
     }
     nextAppData.operatorProfiles=withoutPendingStaff(savedProfiles);
     if(priv.canManageStaff){
       bank.staff.profiles=savedProfiles;
       bank.staff.roster=Array.isArray(nextAppData.staffRoster)?nextAppData.staffRoster:(bank.staff.roster||[]);
     }else{
       nextAppData.staffRoster=bank.staff.roster||bank.appData?.staffRoster||[];
       bank.staff.profiles=savedProfiles;
     }
   }
   if(!priv.canViewReports||!priv.canDeleteRecords)nextAppData.archive=bank.appData?.archive||[];
   bank.appData=nextAppData;bank.statsSource={weeks:nextAppData.weeks||{}};
   const {data:write,error}=await db.from("downtime_central_bank").update({payload:bank,version:(row?.version||0)+1,updated_at:new Date().toISOString()}).eq("id",1).eq("version",Number(body.version)).select("id").maybeSingle();
   if(error||!write)return json({error:"Version conflict; refresh before saving"},409);
   return json({version:(row?.version||0)+1,updatedAt:new Date().toISOString()});
 }
 if(action==="save-settings"){
   const incoming=body?.appData;if(!incoming||typeof incoming!=="object"||Array.isArray(incoming))return json({error:"appData required"},400);
   const canManageAreas=priv.canManageSettings||priv.canManageAreaPresets;
   const canManageReasons=priv.canManageSettings||priv.canManageReasonPresets;
   const canManageSchedule=priv.canManageSettings||priv.canManageShiftSchedule;
   const canManageTasks=priv.canManageSettings||priv.canManageDailyTasks;
   const canManageStaff=!!priv.canManageStaff,canEnterStaff=!!priv.canEnterStaff,canEditStaff=!!priv.canEditStaff,canManageAssignments=!!priv.canManageAssignments,canManageStations=!!priv.canManageSettings;
   const canAddReasons=canManageReasons||!!priv.canAddDowntimeReasons;
   if(!(canManageAreas||canAddReasons||canManageSchedule||canManageTasks||canManageStaff||canEnterStaff||canEditStaff||canManageAssignments||canManageStations))return json({error:"Permission denied"},403);
   const nextAppData={...(bank.appData||{})};
   const cleanList=(value:any,maxItems:number,maxLength:number)=>Array.isArray(value)?value.filter((item:any)=>typeof item==="string"&&item.trim()).slice(0,maxItems).map((item:string)=>item.trim().slice(0,maxLength)):[];
   if(canManageAreas){
     if(!Array.isArray(incoming.areas))return json({error:"Area presets must be an array"},400);
     nextAppData.areas=cleanList(incoming.areas,250,60);
   }
   if(canManageStations&&Object.prototype.hasOwnProperty.call(incoming,"stationConfig")){
     const rawStations=incoming.stationConfig;
     // YARDHUB starts empty, so an installation with no stations yet is valid.
     if(!Array.isArray(rawStations)||rawStations.length>100)return json({error:"Station configuration must contain between 0 and 100 stations"},400);
     const stations=rawStations.map((station:any)=>({id:String(station?.id||"").trim().slice(0,80),name:String(station?.name||"").trim().slice(0,40),category:String(station?.category||"GENERAL").trim().toUpperCase().slice(0,24),active:station?.active!==false,aliases:Array.isArray(station?.aliases)?station.aliases.filter((value:any)=>typeof value==="string"&&value.trim()).slice(0,20).map((value:string)=>value.trim().slice(0,80)):[]}));
     const ids=stations.map((station:any)=>station.id),names=stations.map((station:any)=>station.name.toLowerCase());
     if(stations.some((station:any)=>!station.id||!station.name||!station.category)||new Set(ids).size!==ids.length||new Set(names).size!==names.length||(stations.length>0&&!stations.some((station:any)=>station.active)))return json({error:"Stations need unique IDs and names, and at least one must remain active"},400);
     nextAppData.stationConfig=stations;
   }
   if(canManageReasons){
     if(!Array.isArray(incoming.reasons))return json({error:"Reason presets must be an array"},400);
     nextAppData.reasons=cleanList(incoming.reasons,250,60);
   }else if(canAddReasons){
     const existing=cleanList(bank.appData?.reasons||[],250,60),incomingReasons=cleanList(incoming.reasons||existing,250,60);
     const additions=incomingReasons.filter((value:string)=>!existing.some((old:string)=>old.toLowerCase()===value.toLowerCase()));
     nextAppData.reasons=[...existing,...additions].slice(0,250);
   }
   // Per part/area reason presets: { "<area>": ["reason", ...] }. Each area starts empty; the old
   // flat appData.reasons list is left as stored and never copied into an area.
   const cleanAreaReasons=(value:any)=>{const out:any={};if(!value||typeof value!=="object"||Array.isArray(value))return out;for(const [area,list] of Object.entries(value).slice(0,250)){const name=String(area||"").trim().slice(0,60);if(!name||!Array.isArray(list)||Object.keys(out).some(k=>k.toLowerCase()===name.toLowerCase()))continue;out[name]=cleanList(list,250,60);}return out;};
   if(Object.prototype.hasOwnProperty.call(incoming,"areaReasons")){
     if(!incoming.areaReasons||typeof incoming.areaReasons!=="object"||Array.isArray(incoming.areaReasons))return json({error:"Part / area reason presets must be an object"},400);
     if(canManageReasons){
       nextAppData.areaReasons=cleanAreaReasons(incoming.areaReasons);
     }else if(canAddReasons){
       const merged=cleanAreaReasons(bank.appData?.areaReasons);
       for(const [area,list] of Object.entries(cleanAreaReasons(incoming.areaReasons)) as [string,string[]][]){
         const key=Object.keys(merged).find(k=>k.toLowerCase()===area.toLowerCase());
         const base:string[]=key!==undefined?merged[key]:[];
         const additions=list.filter((value:string)=>!base.some((old:string)=>old.toLowerCase()===value.toLowerCase()));
         if(key===undefined&&!additions.length)continue;
         merged[key!==undefined?key:area]=[...base,...additions].slice(0,250);
       }
       nextAppData.areaReasons=merged;
     }
   }
   if(canManageSchedule){
     if(!incoming.shiftSchedule||typeof incoming.shiftSchedule!=="object"||Array.isArray(incoming.shiftSchedule))return json({error:"Shift schedule must be an object"},400);
     nextAppData.shiftSchedule=incoming.shiftSchedule;
     nextAppData.shiftPresets=Array.isArray(incoming.shiftPresets)?incoming.shiftPresets.filter((p:any)=>p&&typeof p==="object"&&!Array.isArray(p)&&typeof p.name==="string"&&p.config&&typeof p.config==="object").slice(0,50):[];
   }
   if(canManageTasks){
     if(!Array.isArray(incoming.dailyTaskPresets))return json({error:"Daily task presets must be an array"},400);
     nextAppData.dailyTaskPresets=cleanList(incoming.dailyTaskPresets,250,100);
     const allowedTasks=new Set(nextAppData.dailyTaskPresets.map((task:string)=>task.toLowerCase()));
     const weeks=structuredClone(bank.appData?.weeks||{});
     for(const week of Object.values(weeks) as any[]){for(const day of (week?.days||[])){if(Array.isArray(day.dailyTasksDone))day.dailyTasksDone=day.dailyTasksDone.filter((task:any)=>typeof task==='string'&&allowedTasks.has(task.toLowerCase()));}}
     nextAppData.weeks=weeks;
   }
   bank.staff=bank.staff||{roster:[],profiles:{}};
   const currentProfiles=bank.staff.profiles||bank.appData?.operatorProfiles||{};
   const previousStaffRoles=Array.isArray(bank.appData?.staffRoles)?bank.appData.staffRoles:[];
   let staffAuditEvents:any[]=[];
   if(canManageStaff||canEnterStaff||canEditStaff){
     if(incoming.operatorProfiles!==undefined&&(!incoming.operatorProfiles||typeof incoming.operatorProfiles!=="object"||Array.isArray(incoming.operatorProfiles)))return json({error:"Invalid staff profiles"},400);
     if(!Array.isArray(incoming.staffRoster))return json({error:"Invalid staff roster"},400);
     // DEPARTMENTS round 4: staff departments and their worksite roles come
     // from the same departments/roles data the DEPARTMENTS screen manages —
     // every department in yard_departments is a valid staff department
     // (Drivers and custom departments included), and a staff member's
     // worksite role must be an ACTIVE role homed to that department, or no
     // role assigned. The display-only Wagon/Lorry/RoRo Driver is never a
     // staff role. When the departments table is empty or unreadable (not
     // seeded yet), the five known departments below keep staff saves
     // working exactly as before.
     let departmentRoles:Record<string,string[]>={"SCPL":["Main Operator","Picking Line Crew"],"R&M":["Mechanic"],"Management":["Manager"],"SCFL":["Floor Crew"],"Traffic":["Gateman"]};
     if(incoming.operatorProfiles!==undefined){
       try{
         const [{data:staffDepartments},{data:staffYardRoles}]=await Promise.all([
           db.from("yard_departments").select("id,code").order("sortOrder"),
           db.from("yard_roles").select("id,name,status,home_department_id"),
         ]);
         if(Array.isArray(staffDepartments)&&staffDepartments.length){
           const next:Record<string,string[]>={};
           for(const department of staffDepartments as any[])next[String(department.code||"")]=[];
           for(const role of (staffYardRoles||[]) as any[]){
             if(String(role.status||"").toUpperCase()!=="ACTIVE")continue;
             if(String(role.name||"").trim()==="Wagon/Lorry/RoRo Driver")continue;
             const home=(staffDepartments as any[]).find((d:any)=>String(d.id)===String(role.home_department_id||""));
             if(!home||!Object.prototype.hasOwnProperty.call(next,String(home.code||"")))continue;
             next[String(home.code||"")].push(String(role.name||""));
           }
           departmentRoles=next;
         }
       }catch{/* keep the five-department fallback above */}
     }
     const newProfiles=structuredClone(currentProfiles||{});
     for(const [name,incomingProfile] of Object.entries((incoming.operatorProfiles||{}) as Record<string,any>)){
       const cleanName=String(name||"").trim();
       if(!cleanName||cleanName.length>80||!incomingProfile||typeof incomingProfile!=="object"||Array.isArray(incomingProfile))return json({error:"Invalid staff profile entry"},400);
       const hasExistingProfile=Object.prototype.hasOwnProperty.call(newProfiles,cleanName);
       const existing={...((newProfiles as any)[cleanName]||{})};
       if(!hasExistingProfile&&!canEnterStaff&&!canManageStaff)return json({error:"Management INPUT permission is required to add STAFF profiles."},403);
       if(hasExistingProfile&&!canEditStaff&&!canManageStaff){
         const allowedFields=new Set(["department","onSiteRole","onSite"]);
         if(Object.keys(incomingProfile).some((field:string)=>!allowedFields.has(field)&&JSON.stringify((incomingProfile as any)[field])!==JSON.stringify((existing as any)[field])))return json({error:"Management EDIT permission is required to change this STAFF profile field."},403);
       }
       if(!canManageStaff){
         const allowedFields=hasExistingProfile?new Set(["department","onSiteRole","onSite"]):new Set(["department","onSiteRole","onSite","status"]);
         if(Object.keys(incomingProfile).some((field:string)=>!allowedFields.has(field)&&JSON.stringify((incomingProfile as any)[field])!==JSON.stringify((existing as any)[field])))return json({error:"STAFF INPUT / EDIT does not include photo, archive or identity-link management."},403);
         if(hasExistingProfile&&Object.prototype.hasOwnProperty.call(incomingProfile,"status")&&incomingProfile.status!==existing.status)return json({error:"Management MANAGE permission is required to archive or restore STAFF."},403);
       }
       if(("staffId" in incomingProfile&&incomingProfile.staffId!==existing.staffId)||("linkedUserId" in incomingProfile&&incomingProfile.linkedUserId!==existing.linkedUserId)||"userId" in incomingProfile)return json({error:"STAFF Settings cannot create or alter authenticated USER identity links."},400);
       const profile={...existing,...incomingProfile};
       if(!canManageStaff){
         for(const field of Object.keys(existing))if(!["department","onSiteRole","onSite","status"].includes(field))profile[field]=existing[field];
         for(const field of Object.keys(profile))if(!["department","onSiteRole","onSite","status"].includes(field)&&!Object.prototype.hasOwnProperty.call(existing,field))delete profile[field];
       }
       for(const field of ["staffId","linkedUserId"]){if(Object.prototype.hasOwnProperty.call(existing,field))profile[field]=existing[field];else delete profile[field]}
       const department=String(profile.department||"");
       if(department){
         if(!Object.prototype.hasOwnProperty.call(departmentRoles,department))return json({error:"Invalid staff department"},400);
         const staffRole=String(profile.onSiteRole||"");
         if(staffRole&&!departmentRoles[department].includes(staffRole))return json({error:"WORKSITE ROLE does not match the selected department"},400);
         if(department==="SCPL"&&canManageAssignments){
           const requestedStation=String(profile.station??profile.assignedStation??"").trim();
           if(requestedStation){
             const stationConfig=Array.isArray(bank.appData?.stationConfig)?bank.appData.stationConfig:[];
             const selected=stationConfig.find((station:any)=>String(station.id||"")===requestedStation||String(station.name||"").toLowerCase()===requestedStation.toLowerCase()||(String(station.name||"")+" · "+String(station.category||"GENERAL")).toLowerCase()===requestedStation.toLowerCase());
             if(!selected||!isAssignableScplStation(selected))return json({error:"SCPL staff may only be assigned to Stations 1-6"},400);
           }
         }else if(department!=="SCPL"&&canManageAssignments){
           profile.station="";
           profile.stationLocked=false;
           delete profile.assignedStation;
         }
       }
       if(!canManageAssignments){
         if(department&&department!=="SCPL"){
           profile.station="";
           profile.stationLocked=false;
           delete profile.assignedStation;
         }else{
           if("station" in existing)profile.station=existing.station;else delete profile.station;
           if("assignedStation" in existing)profile.assignedStation=existing.assignedStation;else delete profile.assignedStation;
           if("stationLocked" in existing)profile.stationLocked=existing.stationLocked;else delete profile.stationLocked;
         }
       }else{
         const wasLocked=existing.stationLocked===true;
         const explicitlyUnlocked=profile.stationLocked===false;
         const requestedStation=String(profile.station??profile.assignedStation??"").slice(0,100);
         const currentStation=String(existing.station??existing.assignedStation??"");
         if(wasLocked&&!explicitlyUnlocked&&requestedStation!==currentStation){
           if("station" in existing)profile.station=existing.station;else delete profile.station;
           if("assignedStation" in existing)profile.assignedStation=existing.assignedStation;else delete profile.assignedStation;
           profile.stationLocked=true;
         }else if(wasLocked&&!explicitlyUnlocked){
           profile.stationLocked=true;
         }else if("stationLocked" in profile){
           profile.stationLocked=profile.stationLocked===true;
         }
       }
       (newProfiles as any)[cleanName]=profile;
     }
     let nextStaffRoles=previousStaffRoles;
     if(incoming.staffRoles!==undefined&&!canManageStaff&&JSON.stringify(incoming.staffRoles)!==JSON.stringify(previousStaffRoles))return json({error:"Management MANAGE permission is required to maintain STAFF role definitions."},403);
     if(incoming.staffRoles!==undefined&&canManageStaff){
       if(!Array.isArray(incoming.staffRoles)||incoming.staffRoles.length<1||incoming.staffRoles.length>100)return json({error:"At least one and no more than 100 on-site roles must be configured"},400);
       nextStaffRoles=incoming.staffRoles.map((role:any)=>typeof role==="string"?role.trim():"");
       if(nextStaffRoles.some((role:string)=>!role||role.length>60)||new Set(nextStaffRoles.map((role:string)=>role.toLowerCase())).size!==nextStaffRoles.length)return json({error:"On-site roles must be unique names of 1–60 characters"},400);
       for(const [name,profile] of Object.entries(newProfiles) as [string,any][]){
         const oldRole=String((currentProfiles as any)?.[name]?.onSiteRole||"");
         if(oldRole&&previousStaffRoles.some((role:string)=>role.toLowerCase()===oldRole.toLowerCase())&&!nextStaffRoles.some((role:string)=>role.toLowerCase()===oldRole.toLowerCase())&&String(profile?.onSiteRole||"").toLowerCase()===oldRole.toLowerCase())return json({error:"Reassign staff using a role before removing it"},409);
       }
     }
     const validateStaffRoster=(value:any,label:string)=>{
      if(!Array.isArray(value))throw new Error(label+" must be an array");
      if(value.length>250)throw new Error(label+" cannot contain more than 250 entries");
      const names:string[]=[],seen=new Set<string>();
      for(const raw of value){
       if(typeof raw!=="string")throw new Error(label+" entries must be text");
       const name=raw.trim();
       if(!name)continue;
       if(name.length>80)throw new Error(label+" entries must be 80 characters or fewer");
       const key=name.toLocaleLowerCase();
       if(!seen.has(key)){seen.add(key);names.push(name);}
      }
      return names;
     };
     let incomingRoster:string[],retainedRoster:string[];
     try{
      incomingRoster=validateStaffRoster(incoming.staffRoster,"Incoming staff roster");
      retainedRoster=validateStaffRoster(bank.staff.roster||bank.appData?.staffRoster||[],"Existing staff roster");
     }catch(error){return json({error:error instanceof Error?error.message:"Invalid staff roster"},400);}
     const rosterMap=new Map<string,string>();
     [...retainedRoster,...incomingRoster].forEach((name:string)=>{const key=name.toLocaleLowerCase();if(!rosterMap.has(key))rosterMap.set(key,name)});
     if(rosterMap.size>250)return json({error:"The combined staff roster cannot exceed 250 entries. No entries were saved."},409);
     nextAppData.operatorProfiles=withoutPendingStaff(newProfiles);
     nextAppData.staffRoster=[...rosterMap.values()];
     nextAppData.staffRoles=nextStaffRoles;
     bank.staff.profiles=newProfiles;bank.staff.roster=nextAppData.staffRoster.slice();
     const staffSnapshot=(profile:any)=>profile?{onSiteRole:String(profile.onSiteRole||""),status:String(profile.status||"ACTIVE"),onSite:profile.onSite!==false,station:String(profile.station??profile.assignedStation??""),stationLocked:profile.stationLocked===true}:null;
     const names=new Set([...Object.keys(currentProfiles||{}),...Object.keys(newProfiles||{})]);
     for(const name of names){
       const before=staffSnapshot((currentProfiles as any)?.[name]),after=staffSnapshot((newProfiles as any)?.[name]);
       if(JSON.stringify(before)===JSON.stringify(after))continue;
       const action=!before?"staff-created":after?.status==="ARCHIVED"&&before?.status!=="ARCHIVED"?"staff-archived":before?.status==="ARCHIVED"&&after?.status!=="ARCHIVED"?"staff-restored":"staff-updated";
       staffAuditEvents.push({username:currentUser.username,action,details:{staffName:name,before,after}});
     }
     if(JSON.stringify(previousStaffRoles)!==JSON.stringify(nextStaffRoles))staffAuditEvents.push({username:currentUser.username,action:"staff-roles-updated",details:{before:previousStaffRoles,after:nextStaffRoles}});
   }else if(canManageAssignments){
     const newProfiles=structuredClone(currentProfiles||{});
     for(const [name,profile] of Object.entries((incoming.operatorProfiles||{}) as Record<string,any>)){
       if(!Object.prototype.hasOwnProperty.call(newProfiles,name)||!profile||typeof profile!=="object"||Array.isArray(profile))continue;
       const existing={...(newProfiles as any)[name]};
       const wasLocked=existing.stationLocked===true,hasLockValue="stationLocked" in profile,willBeLocked=hasLockValue?profile.stationLocked===true:wasLocked;
       const requestedStation=String(profile.station??profile.assignedStation??"").slice(0,100);
       const currentStation=String(existing.station??existing.assignedStation??"");
       // Reassigning a locked member requires an explicit unlock in this Staff Settings transaction.
       if(!wasLocked||(hasLockValue&&profile.stationLocked===false)||requestedStation===currentStation){
         if("station" in profile)existing.station=requestedStation;
         else if("assignedStation" in profile)existing.assignedStation=requestedStation;
       }
       if(hasLockValue)existing.stationLocked=willBeLocked;else if(wasLocked)existing.stationLocked=true;
       (newProfiles as any)[name]=existing;
     }
     nextAppData.operatorProfiles=withoutPendingStaff(newProfiles);
     nextAppData.staffRoster=bank.staff.roster||bank.appData?.staffRoster||[];
     bank.staff.profiles=newProfiles;
   }
   bank.appData=nextAppData;if(canManageTasks)bank.statsSource={weeks:nextAppData.weeks||{}};
   const {data:commit,error:commitError}=await db.rpc("downtime_commit_central_bank",{
     p_expected_version:Number(body.version),
     p_payload:bank,
     p_username:currentUser.username,
     p_audit_details:{areas:canManageAreas,reasons:canAddReasons,schedule:canManageSchedule,dailyTasks:canManageTasks,staff:canManageStaff,assignments:canManageAssignments,stations:canManageStations},
     p_staff_audit_events:staffAuditEvents.map((event:any)=>({action:event.action,details:event.details}))
   });
   if(commitError)return json({error:"Central settings and audit transaction failed; no changes were committed"},500);
   const committedVersion=Number((commit as any)?.version);
   if(!Number.isInteger(committedVersion))return json({error:"Version conflict; refresh before saving settings"},409);
   return json({ok:true,version:committedVersion,updatedAt:(commit as any).updatedAt||null});
 }
 if(action==="users"){
   if(!priv.canViewUsers&&!priv.canManageUsers)return json({error:"Permission denied"},403);
   return json({users:bank.users.map(safeUser),tiers:bank.tiers});
 }
 if(action==="user-save"){
   if(!priv.canManageUsers)return json({error:"Staff Management MANAGE or immutable DEV authority is required to maintain ordinary USER identities."},403);
   const username=String(body.username||"").trim(),displayName=String(body.displayName||username).trim(),pin=String(body.pin||"");
   if(!/^[A-Za-z0-9_.-]{2,32}$/.test(username))return json({error:"Invalid username"},400);
   if(!displayName||displayName.length>80)return json({error:"Display name must contain 1–80 characters."},400);
   const idx=bank.users.findIndex((u:any)=>u.username.toLowerCase()===username.toLowerCase());
   const existing=idx>=0?bank.users[idx]:null;
   if(!existing)return json({error:"New accounts must use the canonical USER + STAFF + WORKSITE ROLE provisioning workflow."},409);
   const canonicalIdentity=!!existing.userId&&!!existing.staffId;
   if(canonicalIdentity&&body.tier!=null)return json({error:"Canonical WORKSITE ROLE identities cannot receive legacy tier claims."},400);
   const newTier=canonicalIdentity?undefined:String(body.tier||existing.tier||"USER");
   // The immutable root OWNER is "DEV" in single-company installs; in a platform company it is the
   // first OWNER the company created. Only the root can ever hold the OWNER tier, so OWNER implies root.
   const isRootName=username.toUpperCase()==="DEV"||existing?.tier==="OWNER";
   if(!isDevRoot){
     if(!canonicalIdentity||!existing.userId||!existing.staffId||body.tier!=null)return json({error:"Management MANAGE can maintain only ordinary canonical USER + STAFF identities; legacy tiers and protected identities remain DEV-controlled."},403);
     if(username.toLowerCase()===currentUser.username.toLowerCase())return json({error:"You cannot change your own USER account."},403);
     const [{data:targetRoots,error:targetRootsError},{data:bootstrap,error:bootstrapError}]=await Promise.all([
       db.from("downtime_roots_assignments").select("roots_class,status").eq("user_id",existing.userId).maybeSingle(),
       db.from("downtime_roots_bootstrap").select("user_id").eq("singleton",true).maybeSingle(),
     ]);
     if(targetRootsError||bootstrapError)return json({error:"Protected ROOTS registry is unavailable."},503);
     if(targetRoots||String(bootstrap?.user_id||"").toLowerCase()===String(existing.userId).toLowerCase())return json({error:"Protected ROOTS identities can only be maintained by immutable DEV."},403);
   }else{
     if(!canonicalIdentity&&(!newTier||!tiers.includes(newTier)))return json({error:"Invalid user/tier"},400);
     if((!existing||newTier!==existing.tier)&&!isCentralAdmin)return json({error:"Only immutable DEV can create accounts or assign user tiers."},403);
   }
   if(isRootName){
     if(!isDevRoot)return json({error:"Only root DEV can update root credentials."},403);
     if(!existing||existing.tier!=="OWNER"||newTier!=="OWNER"||body.enabled===false)return json({error:"DEV is the immutable root OWNER and cannot be created, demoted or disabled."},400);
   }else{
     if(newTier==="OWNER")return json({error:"DEV is the only OWNER account. Additional OWNER accounts are prohibited."},403);
     if(newTier==="DEVACC"&&(!existing||existing.tier!=="DEVACC")&&!isDevRoot)return json({error:"Only immutable DEV can assign DEVACC."},403);
     if(existing?.tier==="DEVACC"&&!isCentralBankAccess)return json({error:"Only immutable DEV can modify DEVACC accounts."},403);
     if(existing?.tier==="OWNER")return json({error:"The root OWNER account is protected."},403);
   }
   if(canonicalIdentity&&displayName!==(existing.displayName||existing.username)){
     try{bank=renameLinkedStaffDisplayName(bank,existing.userId,existing.staffId,displayName).payload}
     catch(error){return json({error:error instanceof Error?error.message:"Linked STAFF display-name update failed."},409)}
   }
   let user=bank.users[idx]||existing||{username};
   user.username=username;user.displayName=displayName;if(canonicalIdentity)delete user.tier;else user.tier=newTier;user.enabled=body.enabled!==false;
   if(pin){if(!/^[0-9]{4,8}$/.test(pin))return json({error:"PIN must be 4-8 digits"},400);user.pinSalt=cryptoHex(crypto.getRandomValues(new Uint8Array(16)));user.pinHash=await hashPin(pin,user.pinSalt)}
   if(idx>=0)bank.users[idx]=user;else{if(!pin)return json({error:"PIN required for new user"},400);bank.users.push(user)}
   const {data:write,error}=await db.from("downtime_central_bank").update({payload:bank,version:(row?.version||0)+1,updated_at:new Date().toISOString()}).eq("id",1).eq("version",Number(body.version)).select("id").maybeSingle();
   if(error||!write)return json({error:"Version conflict"},409);
   await db.from("downtime_central_audit").insert({username:currentUser.username,action:"user-save",details:{target:username,tier:newTier}});
   await db.from("downtime_central_sessions").delete().eq("username",existing?.username||username);
   return json({ok:true,version:(row?.version||0)+1});
 }
 if(action==="user-delete"){
   if(!isPermanentDeleteRoot)return json({error:"Only a ROOTS authority (DEV, DEV1 or ADMIN) may perform USER lifecycle operations."},403);
   const target=String(body.username||"").trim();
   if(!target)return json({error:"Username required"},400);
   if(target.toUpperCase()==="DEV"||bank.users.some((u:any)=>u.username.toLowerCase()===target.toLowerCase()&&u.tier==="OWNER"))return json({error:"The DEV root OWNER account cannot be deleted or removed."},403);
   if(bank.users.some((u:any)=>u.username.toLowerCase()===target.toLowerCase()&&u.tier==="DEVACC")&&!isCentralBankAccess)return json({error:"Only immutable DEV can remove DEVACC accounts."},403);
   if(target.toLowerCase()===currentUser.username.toLowerCase())return json({error:"Cannot delete your own account"},400);
   const linkedTarget=bank.users.find((u:any)=>u.username.toLowerCase()===target.toLowerCase());
   if(linkedTarget?.staffId)return json({error:"This USER has a linked STAFF identity. Disable the USER; permanent identity deletion requires the separately approved lifecycle policy."},409);
   bank.users=bank.users.filter((u:any)=>u.username!==target);
   const {data:write,error}=await db.from("downtime_central_bank").update({payload:bank,version:(row?.version||0)+1,updated_at:new Date().toISOString()}).eq("id",1).eq("version",Number(body.version)).select("id").maybeSingle();
   if(error||!write)return json({error:"Version conflict"},409);
   await db.from("downtime_central_audit").insert({username:currentUser.username,action:"user-delete",details:{target}});
   await db.from("downtime_central_sessions").delete().eq("username",target);
   return json({ok:true,version:(row?.version||0)+1});
 }
 if(action==="staff-save"){
   if(!priv.canManageStaff)return json({error:"Management MANAGE permission is required to maintain STAFF profiles."},403);
   const name=String(body.name||"").trim();if(!name||name.length>80)return json({error:"Staff name required"},400);
   bank.staff.profiles=bank.staff.profiles||{};bank.staff.roster=bank.staff.roster||[];
   const existingProfile=bank.staff.profiles[name]||bank.appData?.operatorProfiles?.[name]||{};
   const proposedProfile=body.profile&&typeof body.profile==="object"&&!Array.isArray(body.profile)?body.profile:{};
   if(("staffId" in proposedProfile&&proposedProfile.staffId!==existingProfile.staffId)||("linkedUserId" in proposedProfile&&proposedProfile.linkedUserId!==existingProfile.linkedUserId)||"userId" in proposedProfile)return json({error:"STAFF-only saves cannot create or alter authenticated USER identity links."},400);
   const nextProfile={...existingProfile,...proposedProfile,name};
   for(const field of ["staffId","linkedUserId"]){if(Object.prototype.hasOwnProperty.call(existingProfile,field))nextProfile[field]=existingProfile[field];else delete nextProfile[field]}
   if(!priv.canManageAssignments){
     if("station" in existingProfile)nextProfile.station=existingProfile.station;else delete nextProfile.station;
     if("assignedStation" in existingProfile)nextProfile.assignedStation=existingProfile.assignedStation;else delete nextProfile.assignedStation;
     if("stationLocked" in existingProfile)nextProfile.stationLocked=existingProfile.stationLocked;else delete nextProfile.stationLocked;
   }else{
     const wasLocked=existingProfile.stationLocked===true;
     const hasLockValue=Object.prototype.hasOwnProperty.call(proposedProfile,"stationLocked");
     const explicitlyUnlocked=hasLockValue&&proposedProfile.stationLocked===false;
     if(wasLocked&&!explicitlyUnlocked){
       if("station" in existingProfile)nextProfile.station=existingProfile.station;else delete nextProfile.station;
       if("assignedStation" in existingProfile)nextProfile.assignedStation=existingProfile.assignedStation;else delete nextProfile.assignedStation;
       nextProfile.stationLocked=true;
     }else if(hasLockValue){
       nextProfile.stationLocked=proposedProfile.stationLocked===true;
     }
   }
   bank.staff.profiles[name]=nextProfile;
   if(!bank.staff.roster.includes(name))bank.staff.roster.push(name);
   bank.appData.operatorProfiles=bank.appData.operatorProfiles||{};bank.appData.operatorProfiles[name]=bank.staff.profiles[name];
   bank.appData.staffRoster=bank.staff.roster.slice();
   const {data:write,error}=await db.from("downtime_central_bank").update({payload:bank,version:(row?.version||0)+1,updated_at:new Date().toISOString()}).eq("id",1).eq("version",Number(body.version)).select("id").maybeSingle();
   if(error||!write)return json({error:"Version conflict"},409);
   await db.from("downtime_central_audit").insert({username:currentUser.username,action:"staff-save",details:{name}});
   return json({ok:true,version:(row?.version||0)+1});
 }
 if(action==="staff-original-upload"){
   if(!priv.canManageStaff)return json({error:"Permission denied"},403);
   const slug=String(body.staffKey||"").trim().toLowerCase();
   if(!/^[a-z0-9]{1,30}$/.test(slug))return json({error:"Invalid STAFF destination"},400);
   if(body.mimeType!=="image/png")return json({error:"Only PNG originals are accepted"},415);
   const encoded=String(body.base64||"");
   if(!encoded||encoded.length>7_000_000||!/^[A-Za-z0-9+/]+={0,2}$/.test(encoded))return json({error:"PNG upload is missing or exceeds the 5 MB limit"},413);
   let bytes:Uint8Array;try{bytes=Uint8Array.from(atob(encoded),c=>c.charCodeAt(0))}catch{return json({error:"Invalid base64 image"},400)}
   if(bytes.length<8||bytes.length>5*1024*1024)return json({error:"PNG must be between 8 bytes and 5 MB"},413);
   const signature=[137,80,78,71,13,10,26,10];if(signature.some((v,i)=>bytes[i]!==v))return json({error:"PNG signature validation failed"},415);
   const token=Deno.env.get("GITHUB_STAFF_IMAGE_TOKEN");if(!token)return json({error:"GitHub originals upload is not configured on the server"},503);
   const path="assets/staff/originals/"+slug+"/original.png",api="https://api.github.com/repos/aka30art/DOWNTIME/contents/"+path;
   const ghHeaders={"Authorization":"Bearer "+token,"Accept":"application/vnd.github+json","X-GitHub-Api-Version":"2022-11-28","Content-Type":"application/json"};
   let currentSha:string|undefined;const get=await fetch(api+"?ref=main",{headers:ghHeaders});
   if(get.ok){const current=await get.json();currentSha=current.sha}else if(get.status!==404)return json({error:"GitHub destination lookup failed"},502);
   const payload:any={message:"Update STAFF original photo: "+slug,content:encoded,branch:"main"};if(currentSha)payload.sha=currentSha;
   const put=await fetch(api,{method:"PUT",headers:ghHeaders,body:JSON.stringify(payload)});
   if(!put.ok){let detail="GitHub rejected the image update";try{const err=await put.json();if(err?.message)detail=String(err.message).slice(0,180)}catch{}return json({error:detail},502)}
   const saved=await put.json();await db.from("downtime_central_audit").insert({username:currentUser.username,action:"staff-original-upload",details:{staff:slug,path,bytes:bytes.length,commit:saved?.commit?.sha||null}});
   return json({ok:true,staff:slug,path,commitSha:saved?.commit?.sha||null});
 }
 if(action==="staff-photo-url"){
   if(!priv.canManageStaff)return json({error:"Permission denied"},403);
   const name=String(body.name||"").trim();if(!name)return json({error:"Staff name required"},400);
   const path=name.toLowerCase().replace(/[^a-z0-9_-]/g,"-")+"/"+crypto.randomUUID();
   const {data,error}=await db.storage.bucket("downtime-staff-photos").createSignedUploadUrl(path);
   if(error)return json({error:error.message},500);
   return json({path,token:data.token,signedUrl:data.signedUrl});
 }
 if(action==="staff-photo-read"){
   const path=String(body.path||"");if(!path||path.length>300)return json({error:"Invalid path"},400);
   if(!priv.canViewStaff&&!priv.canManageStaff)return json({error:"Permission denied"},403);
   const {data,error}=await db.storage.bucket("downtime-staff-photos").createSignedUrl(path,120);
   if(error)return json({error:error.message},404);
   return json({url:data.signedUrl});
 }
 if(action==="staff-photo-remove"){
   if(!priv.canManageStaff)return json({error:"Permission denied"},403);
   const path=String(body.path||"").trim(),parts=path.split("/");
   if(parts.length!==2||!/^[a-z0-9_-]{1,80}$/i.test(parts[0])||!/^[0-9a-f-]{36}$/i.test(parts[1]))return json({error:"Invalid staff photo path"},400);
   const {error}=await db.storage.bucket("downtime-staff-photos").remove([path]);
   if(error)return json({error:error.message},500);
   await db.from("downtime_central_audit").insert({username:currentUser.username,action:"staff-photo-remove",details:{path}});
   return json({ok:true});
 }
 if(action==="report-save"){
   if(!priv.canExportReports)return json({error:"Permission denied"},403);
   const weekStart=String(body.weekStart||"").trim();
   if(!weekStart||weekStart.length>32||/[\\/]/.test(weekStart))return json({error:"A valid week start is required"},400);
   const fileName=String(body.fileName||"").trim();
   if(!fileName||fileName.length>200||/[\\/]/.test(fileName))return json({error:"A valid file name is required"},400);
   const operators=body.operators;
   if(!operators||typeof operators!=="object"||Array.isArray(operators))return json({error:"Operators are required"},400);
   const fileSizeBytes=Number(body.fileSizeBytes);
   if(!Number.isInteger(fileSizeBytes)||fileSizeBytes<1||fileSizeBytes>25*1024*1024)return json({error:"File size must be between 1 byte and 25 MB"},413);
   const encoded=String(body.pdfBase64||"");
   if(!encoded||encoded.length>35_000_000||!/^[A-Za-z0-9+/]+={0,2}$/.test(encoded))return json({error:"PDF upload is missing or exceeds the 25 MB limit"},413);
   let bytes:Uint8Array;try{bytes=Uint8Array.from(atob(encoded),c=>c.charCodeAt(0))}catch{return json({error:"Invalid base64 PDF"},400)}
   if(bytes.length!==fileSizeBytes)return json({error:"PDF size does not match the uploaded file"},400);
   const storagePath=weekStart+"/"+Date.now()+"_"+fileName;
   const {error:uploadError}=await db.storage.bucket("downtime-pdfs").upload(storagePath,bytes,{contentType:"application/pdf",upsert:false});
   if(uploadError)return json({error:uploadError.message||"Weekly PDF upload failed"},500);
   const {data:saved,error:insertError}=await db.from("downtime_reports").insert({week_start:weekStart,operators,file_name:fileName,storage_path:storagePath,file_size_bytes:bytes.length}).select("id,created_at").single();
   if(insertError||!saved){await db.storage.bucket("downtime-pdfs").remove([storagePath]);return json({error:insertError?.message||"Weekly PDF record could not be saved"},500);}
   const {data:older,error:listError}=await db.from("downtime_reports").select("id,storage_path").order("created_at",{ascending:false});
   if(!listError&&(older||[]).length>12){
     const old=(older||[]).slice(12),paths=old.map((x:any)=>x.storage_path),ids=old.map((x:any)=>x.id);
     const {error:removeError}=await db.storage.bucket("downtime-pdfs").remove(paths);
     if(!removeError)await db.from("downtime_reports").delete().in("id",ids);
   }
   return json({id:saved.id,storagePath,fileName,createdAt:saved.created_at});
 }
 if(action==="report-list"){
   if(!priv.canViewReports)return json({error:"Permission denied"},403);
   const {data,error}=await db.from("downtime_reports").select("id,week_start,operators,file_name,storage_path,file_size_bytes,created_at").order("created_at",{ascending:false});
   if(error)return json({error:error.message||"Weekly PDF archive unavailable"},500);
   return json({reports:(data||[]).map((r:any)=>({id:r.id,week_start:r.week_start,operators:r.operators,file_name:r.file_name,storage_path:r.storage_path,file_size_bytes:r.file_size_bytes,created_at:r.created_at}))});
 }
 if(action==="report-download"){
   if(!priv.canViewReports && !priv.canExportReports)return json({error:"Permission denied"},403);
   const storagePath=String(body.storagePath||"");
   if(!storagePath||storagePath.length>300)return json({error:"Invalid path"},400);
   const {data,error}=await db.storage.bucket("downtime-pdfs").createSignedUrl(storagePath,300);
   if(error||!data?.signedUrl)return json({error:error?.message||"Unable to create a secure PDF link."},404);
   return json({signedUrl:data.signedUrl});
 }
 if(action==="report-delete"){
   if(!priv.canDeleteRecords)return json({error:"Permission denied"},403);
   const id=body.id;
   if(id===undefined||id===null||String(id).trim()==="")return json({error:"Report id is required"},400);
   const storagePath=String(body.storagePath||"").trim();
   if(!storagePath||storagePath.length>300)return json({error:"Invalid path"},400);
   const {error:removeError}=await db.storage.bucket("downtime-pdfs").remove([storagePath]);
   if(removeError)return json({error:removeError.message||"File delete failed"},500);
   const {error:deleteError}=await db.from("downtime_reports").delete().eq("id",id);
   if(deleteError)return json({error:deleteError.message||"Archive record delete failed"},500);
   return json({ok:true});
 }
 if(action==="set-plant-status"){
   if(!priv.canControlPlantPower)return json({error:"Permission denied"},403);
   if(typeof body.plantOn!=="boolean")return json({error:"plantOn must be boolean"},400);
   bank.appData=bank.appData||{};
   bank.appData.plantOn=body.plantOn;
   const {data:write,error}=await db.from("downtime_central_bank").update({payload:bank,version:(row?.version||0)+1,updated_at:new Date().toISOString()}).eq("id",1).eq("version",Number(body.version)).select("id").maybeSingle();
   if(error||!write)return json({error:"Version conflict; refresh before changing plant status"},409);
   await db.from("downtime_central_audit").insert({username:currentUser.username,action:"set-plant-status",details:{plantOn:body.plantOn}});
   return json({version:(row?.version||0)+1,updatedAt:new Date().toISOString()});
 }
 if(action==="tiers-save"){
   return json({error:"Legacy account-tier permissions are retired. Configure department access through canonical WORKSITE ROLE."},410);
 }
 if(action==="logout"){await db.from("downtime_central_sessions").delete().eq("token_hash",tokenHash);return json({ok:true});}
 return json({error:"Unknown action"},400);
});

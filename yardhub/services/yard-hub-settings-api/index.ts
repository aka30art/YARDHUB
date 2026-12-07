import { createClient } from "../../../src/infrastructure/github-client-shim.js";
import { resolveAccessLevel, resolveYardRoleModulePermissions, resolveYardRolePermissions, YARD_ROLE_BOOKING_DEPARTMENT, YARD_ROLE_BULLETIN_DEPARTMENT, YARD_ROLE_DEPARTMENTS, YARD_ROLE_DRIVERS_DEPARTMENT, YARD_ROLE_SKIPS_DEPARTMENT, YARD_ROLE_VEHICLES_DEPARTMENT } from "./_shared/yard-role-resolver.mjs";
import { canAssignYardRoleToTarget, canInteractWithRootsTarget, resolveRootsAuthority, rootsCapabilities } from "./_shared/roots-authority.mjs";

const allowedOrigin = "https://aka30art.github.io";
const tierNames = ["OWNER", "DEVACC", "ADMIN", "MANAGER", "SUPERVISOR", "MECHANIC", "USER", "SPECTATOR"] as const;
const editableByAdmin = ["MANAGER", "SUPERVISOR", "MECHANIC", "USER", "SPECTATOR"] as const;
const accessModes = ["NONE", "READ", "INPUT", "EDIT"] as const;
const headers = {
  "Access-Control-Allow-Origin": allowedOrigin,
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-downtime-session",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Cache-Control": "no-store",
  "Vary": "Origin",
  "Content-Type": "application/json",
};
// The six fixed STAFF operational roles are preset as canonical Worksite Roles so they can be
// assigned without being created first. Each preset gets its home-department level below and
// OFF elsewhere; protected ROOTS can change the matrix afterwards in DEPARTMENTS.
// Home levels (user decision 3 Dec 2026 — presets are seed-only, existing roles are
// stored data and are not rewritten by this preset; see the Main Operator override in
// yard-role-resolver.mjs, which applies SCPL MANAGE to the existing role as well):
// Manager: Management MANAGE — edits staff profiles, manages the staff directory and
// assigns Yard Roles (assign-user-role requires Management MANAGE, EDIT cannot cover it).
// Gateman: Traffic EDIT — DEPARTs vehicles and edits visits; cannot delete visits or
// manage customers/waste types (MANAGE-only). Mechanic: R&M EDIT — updates faults, adds
// notes, attaches evidence and marks SOLVED; cannot delete faults or manage presets
// (MANAGE-only). Main Operator: SCPL MANAGE (unchanged). Picking Line Crew: SCPL INPUT
// (unchanged). Floor Crew: SCFL INPUT (unchanged) — SCFL has no connected module, so
// this role still opens no module; no module was invented for it.
const worksiteRoleDepartments = ["SCPL", "R&M", "Management", "SCFL", "Traffic"] as const;
// Bulletin Board (optional sixth access row): Manager gets MANAGE, which also
// approves purchase requests; every other preset gets INPUT (view and add).
// Existing roles are stored data and are not rewritten by this preset.
const bulletinPresetRow = (name: string) => {
  const isManager = name === "Manager";
  return { department: "Bulletin", can_view: true, can_enter: true, can_edit: isManager, can_manage: isManager };
};
// SKIPS / BOOKING preset rows (DESIGN §5.3, D4 — seed-only, like Bulletin):
// Manager MANAGE/MANAGE; Mechanic Skips INPUT (condition/repair) and Booking
// READ ONLY; Gateman and Main Operator READ ONLY/READ ONLY; Picking Line Crew
// and Floor Crew OFF/OFF. There is no "Office" preset role; a manager sets
// EDIT/EDIT for office staff deliberately in ACCESS AND RIGHTS. Existing
// roles are stored data and are not rewritten by this preset.
const skipsBookingPresetRows = (name: string) => {
  const level = (name === "Manager" ? "MANAGE" : name === "Mechanic" ? "INPUT" : name === "Gateman" || name === "Main Operator" ? "READ ONLY" : "OFF");
  const bookingLevel = (name === "Manager" ? "MANAGE" : name === "Mechanic" || name === "Gateman" || name === "Main Operator" ? "READ ONLY" : "OFF");
  const flags = (lv: string) => ({ can_view: lv !== "OFF", can_enter: ["INPUT", "EDIT", "MANAGE"].includes(lv), can_edit: ["EDIT", "MANAGE"].includes(lv), can_manage: lv === "MANAGE" });
  return [
    { department: "Skips", ...flags(level) },
    { department: "Booking", ...flags(bookingLevel) },
  ];
};
// Drivers preset row (DEPARTMENTS redesign, 7 Dec 2026): OFF for every
// preset, including Driver — Drivers is the Driver role's HOME department,
// not a matrix level it holds. Seed-only, like Bulletin.
const driversPresetRow = () => ({ department: "Drivers", ...levelFlags("OFF") });
const worksiteRoleHomeLevels: Record<string, "INPUT" | "EDIT" | "MANAGE"> = {
  "Manager": "MANAGE",
  "Mechanic": "EDIT",
  "Picking Line Crew": "INPUT",
  "Floor Crew": "INPUT",
  "Gateman": "EDIT",
  "Main Operator": "MANAGE",
};
const levelFlags = (level: string) => ({
  can_view: level !== "OFF",
  can_enter: ["INPUT", "EDIT", "MANAGE"].includes(level),
  can_edit: ["EDIT", "MANAGE"].includes(level),
  can_manage: level === "MANAGE",
});
const worksiteRolePresets = [
  ...([
  ["Manager", "Management"],
  ["Mechanic", "R&M"],
  ["Picking Line Crew", "SCPL"],
  ["Floor Crew", "SCFL"],
  ["Gateman", "Traffic"],
  ["Main Operator", "SCPL"],
] as const).map(([name, home]) => ({
  name,
  description: "Preset Worksite Role · " + home,
  homeDepartment: home,
  permissions: [...worksiteRoleDepartments.map(department => {
    const level = department === home ? worksiteRoleHomeLevels[name] : "OFF";
    return { department, ...levelFlags(level) };
  }), bulletinPresetRow(name), ...skipsBookingPresetRows(name), driversPresetRow()],
})),
  // Machine Operator/Driver (round 4, 7 Dec 2026 — the stored "Driver"
  // preset, renamed: machine operators/drivers. Vehicles EDIT so a driver
  // can flip the on/off-road toggle and enter weekly mileage; every other
  // row OFF, no delete/manage. Seed-only — existing stored roles unchanged.
  // Home department Drivers (DEPARTMENTS redesign, 7 Dec 2026). The seed
  // and the department-repair-homes step rename a stored "Driver" role to
  // this name in place (same id, matrix and assignments).
  {
    name: "Machine Operator/Driver",
    description: "Preset Worksite Role · Drivers",
    homeDepartment: "Drivers",
    permissions: [
      ...worksiteRoleDepartments.map(department => ({ department, ...levelFlags("OFF") })),
      { department: "Bulletin", ...levelFlags("OFF") },
      { department: "Skips", ...levelFlags("OFF") },
      { department: "Booking", ...levelFlags("OFF") },
      { department: "Vehicles", ...levelFlags("EDIT") },
      { department: "Drivers", ...levelFlags("OFF") },
    ],
  },
  // Wagon/Lorry/RoRo Driver (round 4, 7 Dec 2026 — the second driver type:
  // wagon, lorry and RoRo drivers). Until DAILY is implemented (daily check
  // sheets for every machinery and vehicle), this role is DISPLAY ONLY: all
  // OFF, created DRAFT so it can never be assigned to a user, and never
  // offered as an assignable role. No access levels invented for it.
  {
    name: "Wagon/Lorry/RoRo Driver",
    description: "Preset Worksite Role · Drivers — display only until DAILY",
    homeDepartment: "Drivers",
    status: "DRAFT",
    permissions: [
      ...worksiteRoleDepartments.map(department => ({ department, ...levelFlags("OFF") })),
      { department: "Bulletin", ...levelFlags("OFF") },
      { department: "Skips", ...levelFlags("OFF") },
      { department: "Booking", ...levelFlags("OFF") },
      { department: "Vehicles", ...levelFlags("OFF") },
      { department: "Drivers", ...levelFlags("OFF") },
    ],
  },
];
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers });
const hex = (bytes: Uint8Array) => Array.from(bytes, b => b.toString(16).padStart(2, "0")).join("");
const digest = async (value: string) => hex(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value))));
const safeUser = (user: any) => ({
  username: String(user.username || ""),
  displayName: String(user.displayName || user.username || ""),
  tier: String(user.tier || "USER"),
  enabled: user.enabled !== false,
  userId: user.userId || null,
  staffId: user.staffId || null,
});

function isRootDev(user: any, legacyTier: string) {
  // Only the immutable root can hold the OWNER tier ("DEV" in single-company installs,
  // the company's first OWNER in multi-company mode).
  return legacyTier === "OWNER";
}
function isHubSettingsAdmin(user: any, hubTier: string, legacyTier: string) {
  return isRootDev(user, legacyTier) || hubTier === "DEVACC" || hubTier === "ADMIN";
}
function isRootAdmin(user: any, hubTier: string, legacyTier: string) {
  return isRootDev(user, legacyTier) || hubTier === "DEVACC";
}
function assignedHubTier(config: any, username: string) {
  const saved = String(config?.userTiers?.[String(username || "").trim().toLowerCase()] || "").toUpperCase();
  const customTiers = Array.isArray(config?.customTiers) ? config.customTiers : [];
  const retired = Array.isArray(config?.retiredTiers) ? config.retiredTiers : [];
  return (tierNames.includes(saved as any) && !retired.includes(saved)) || customTiers.includes(saved) ? saved : "USER";
}
function normalizeTierPermissions(input: any, current: any, editableRoles: readonly string[]) {
  if (!input || typeof input !== "object" || Array.isArray(input)) throw new Error("Tier permissions are required.");
  if (Number(input.schemaVersion) !== 1) throw new Error("Unsupported WS PILOT permission schema.");
  if (!input.tiers || typeof input.tiers !== "object" || Array.isArray(input.tiers)) throw new Error("Tier profiles are required.");
  const customTiers = Array.isArray(input.customTiers) ? input.customTiers : (Array.isArray(current?.customTiers) ? current.customTiers : []);
  if (customTiers.length > 30 || customTiers.some((name: unknown) => typeof name !== "string" || !/^[A-Z][A-Z0-9_]{1,23}$/.test(name) || tierNames.includes(name as any)) || new Set(customTiers).size !== customTiers.length) throw new Error("Invalid custom tier names.");
  const retiredTiers = Array.isArray(input.retiredTiers) ? input.retiredTiers : (Array.isArray(current?.retiredTiers) ? current.retiredTiers : []);
  if (retiredTiers.some((name: unknown) => typeof name !== "string" || !tierNames.includes(name as any) || ["OWNER", "DEVACC"].includes(name)) || new Set(retiredTiers).size !== retiredTiers.length) throw new Error("Invalid retired tier names.");
  const allTierNames = [...tierNames.filter(name => !retiredTiers.includes(name)), ...customTiers];
  if (Object.keys(input.tiers).some((key) => !allTierNames.includes(key))) throw new Error("Unknown tier profile.");
  const currentTiers = current?.tiers && typeof current.tiers === "object" ? current.tiers : {};
  const nextTiers: Record<string, Record<string, string>> = {};
  for (const tier of allTierNames) {
    const existing = currentTiers[tier] || {};
    const legacyMode = accessModes.includes(existing.repairMaintenance) ? existing.repairMaintenance : "NONE";
    nextTiers[tier] = { floor: accessModes.includes(existing.floor) ? existing.floor : "NONE", checkSheets: accessModes.includes(existing.checkSheets) ? existing.checkSheets : "NONE", repairMaintenance: legacyMode, repairMaintenanceMachinery: accessModes.includes(existing.repairMaintenanceMachinery) ? existing.repairMaintenanceMachinery : legacyMode };
  }
  for (const role of editableRoles) {
    const value = input.tiers[role];
    if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Missing permission profile for " + role + ".");
    const keys = ["floor", "checkSheets", "repairMaintenance", "repairMaintenanceMachinery"];
    if (Object.keys(value).some((key) => !keys.includes(key)) || ["floor", "checkSheets", "repairMaintenance"].some((key) => !Object.prototype.hasOwnProperty.call(value, key))) throw new Error("Invalid application permission keys for " + role + ".");
    for (const key of keys as ("floor" | "checkSheets" | "repairMaintenance" | "repairMaintenanceMachinery")[]) {
      const mode = key === "repairMaintenanceMachinery" ? (value[key] ?? value.repairMaintenance) : value[key];
      if (!accessModes.includes(mode)) throw new Error("Invalid " + key + " permission for " + role + ".");
      nextTiers[role][key] = mode;
    }
  }
  return { schemaVersion: 1, customTiers, retiredTiers, tiers: nextTiers, userTiers: current?.userTiers && typeof current.userTiers === "object" && !Array.isArray(current.userTiers) ? structuredClone(current.userTiers) : {} };
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    if (req.headers.get("origin") && req.headers.get("origin") !== allowedOrigin) return new Response("Forbidden", { status: 403 });
    return new Response("ok", { headers });
  }
  if (req.headers.get("origin") && req.headers.get("origin") !== allowedOrigin) return json({ error: "Origin denied" }, 403);
  if (req.method !== "POST") return json({ error: "POST only" }, 405);

  const url = Deno.env.get("GITHUB_DATA_URL");
  const key = Deno.env.get("GITHUB_DATA_KEY");
  if (!url || !key) return json({ error: "WS PILOT settings service configuration missing." }, 500);
  const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });

  let body: Record<string, unknown>;
  try { body = await req.json(); } catch { return json({ error: "Invalid JSON request." }, 400); }
  const action = String(body.action || "");
  const rawToken = req.headers.get("x-downtime-session") || "";
  if (!rawToken) return json({ error: "WS PILOT session required. Sign in first." }, 401);

  const tokenHash = await digest(rawToken);
  const { data: session, error: sessionError } = await db.from("downtime_central_sessions")
    .select("username,expires_at")
    .eq("token_hash", tokenHash)
    .gt("expires_at", new Date().toISOString())
    .maybeSingle();
  if (sessionError || !session) return json({ error: "WS PILOT session expired. Sign in again." }, 401);

  const { data: bankRow, error: bankError } = await db.from("downtime_central_bank")
    .select("payload,version")
    .eq("id", 1)
    .maybeSingle();
  if (bankError || !bankRow?.payload) return json({ error: "Central user directory is unavailable." }, 503);

  const bank = bankRow.payload as Record<string, any>;
  const user = (Array.isArray(bank.users) ? bank.users : []).find((item: any) =>
    String(item.username).toLowerCase() === String(session.username).toLowerCase() && item.enabled !== false
  );
  if (!user) return json({ error: "This account is disabled or no longer exists." }, 401);
  const [{ data: bootstrapRow, error: bootstrapError }, { data: rootsAssignment, error: rootsAssignmentError }] = await Promise.all([
    db.from("downtime_roots_bootstrap").select("user_id").eq("singleton", true).maybeSingle(),
    user.userId ? db.from("downtime_roots_assignments").select("user_id,staff_id,roots_class,status,version,revoked_at").eq("user_id", user.userId).maybeSingle() : Promise.resolve({ data: null, error: null }),
  ]);
  if (bootstrapError || rootsAssignmentError) return json({ error: "Protected ROOTS identity registry is unavailable." }, 503);
  const rootsAuthority = resolveRootsAuthority(user, rootsAssignment, bootstrapRow?.user_id || null);
  const rootCapabilities = rootsCapabilities(rootsAuthority);
  let actorModuleRights: Record<string, any> = {};
  if (user.userId && user.staffId && !rootCapabilities.hasAutomaticDepartmentManage) {
    const { data: actorAssignment, error: actorAssignmentError } = await db.from("yard_role_assignments")
      .select("user_id,staff_id,yard_role_id,status").eq("user_id", user.userId).eq("status", "ACTIVE").maybeSingle();
    if (actorAssignmentError) return json({ error: "Canonical WORKSITE ROLE assignment is unavailable." }, 503);
    if (actorAssignment && String(actorAssignment.staff_id).toLowerCase() === String(user.staffId).toLowerCase()) {
      const [{ data: actorRole, error: actorRoleError }, { data: actorPermissions, error: actorPermissionsError }] = await Promise.all([
        db.from("yard_roles").select("id,name,description,status").eq("id", actorAssignment.yard_role_id).eq("status", "ACTIVE").maybeSingle(),
        db.from("yard_role_department_permissions").select("yard_role_id,department,can_view,can_enter,can_edit,can_manage").eq("yard_role_id", actorAssignment.yard_role_id),
      ]);
      if (actorRoleError || actorPermissionsError) return json({ error: "Canonical WORKSITE ROLE permissions are unavailable." }, 503);
      if (actorRole) {
        try { actorModuleRights = resolveYardRoleModulePermissions(resolveYardRolePermissions(actorRole, actorPermissions || [])); }
        catch (error) { return json({ error: error instanceof Error ? error.message : "Canonical WORKSITE ROLE permissions are invalid." }, 503); }
      }
    }
  }
  const staffRights = actorModuleRights["Staff & Management"] || {};
  // Round 4: the DEV account is recognised by username + OWNER tier even
  // before the one-time identity binding gives it an immutable USER ID.
  // Without this, DEV is treated as an ordinary user with no department
  // access and settings-state 403s — the seed failure is never visible.
  // This grants VIEW of the directory only: rootsAuthority stays null, so
  // canManageStaffDirectory is false and every ROOTS-gated action still
  // 403s; the seed itself still 409s for DEV until the binding is done.
  const isDevWithoutUserId = String(user.username || "").toUpperCase() === "DEV"
    && !/^[0-9a-f-]{36}$/i.test(String(user.userId || ""))
    && String(user.tier || "").toUpperCase() === "OWNER";
  const canManageStaffDirectory = rootCapabilities.hasAutomaticDepartmentManage || staffRights.manage === true;
  const canViewStaffDirectory = isDevWithoutUserId || canManageStaffDirectory || staffRights.view === true;
  const isProtectedRoot = rootCapabilities.hasAutomaticDepartmentManage;
  const { data: configRow, error: configError } = await db.from("yard_hub_tier_config")
    .select("payload,version,updated_by,updated_at")
    .eq("id", 1)
    .maybeSingle();
  if (configError || !configRow?.payload) return json({ error: "WS PILOT permission settings are unavailable." }, 503);

  const legacyTier = String(user.tier || "USER").toUpperCase();
  const hubTier = assignedHubTier(configRow.payload, user.username);
  const permissionTier = isProtectedRoot ? "OWNER" : hubTier;
  const isAdmin = isProtectedRoot || isHubSettingsAdmin(user, hubTier, legacyTier);
  const legacyPermissions = bank.tiers?.[legacyTier] || {};
  const hasCanonicalYardRole = Boolean(user.yardRoleId);
  const hasAnyDepartmentAccess = Object.values(actorModuleRights).some((rights: any) => rights.view === true || rights.enter === true || rights.edit === true || rights.manage === true);
  const hasCanonicalIdentity = Boolean(user.userId || user.staffId);
  const canAccessYardHub = isProtectedRoot || (hasCanonicalIdentity ? hasAnyDepartmentAccess : (!hasCanonicalYardRole && (legacyPermissions.canAccessYardHub !== false || isRootDev(user, legacyTier))));
  const canManageCentralUsers = rootsAuthority === "DEV";

  if (action === "my-access") {
    const myPermissions = configRow.payload?.tiers?.[permissionTier] || { floor: "NONE", checkSheets: "NONE", repairMaintenance: "NONE" };
    return json({
      user: { ...safeUser(user), legacyTier, hubTier },
      canManageSettings: isProtectedRoot && canAccessYardHub,
      canManageCentralUsers,
      canManageStaffUsers: canManageStaffDirectory,
      canViewStaffUsers: canViewStaffDirectory,
      canAccessYardHub,
      rootsAuthority,
      canManageYardRoles: rootCapabilities.canManageYardRoles,
      canManageRoots: rootCapabilities.canBrowseRoots,
      sections: {
        floor: myPermissions.floor,
        checkSheets: myPermissions.checkSheets,
        repairMaintenance: myPermissions.repairMaintenance,
        repairMaintenanceMachinery: myPermissions.repairMaintenanceMachinery ?? myPermissions.repairMaintenance,
      },
      permissionVersion: Number(configRow.version),
    });
  }

  if (action === "roots-state") {
    if (!rootCapabilities.canBrowseRoots) return json({ error: "The protected ROOTS directory is restricted to DEV." }, 403);
    const { data: assignments, error: assignmentsError } = await db.from("downtime_roots_assignments")
      .select("user_id,staff_id,roots_class,status,version,assigned_by_username,created_at,updated_at,revoked_at")
      .order("created_at");
    if (assignmentsError) return json({ error: "Protected ROOTS registry is unavailable." }, 503);
    const usersById = new Map((Array.isArray(bank.users) ? bank.users : []).filter((account: any) => account.userId).map((account: any) => [String(account.userId).toLowerCase(), account]));
    const activeRootUserIds = new Set((assignments || []).filter((assignment: any) => assignment.status === "ACTIVE").map((assignment: any) => String(assignment.user_id).toLowerCase()));
    const profiles = Object.values(bank.staff?.profiles || {}) as any[];
    const eligibleUsers = (Array.isArray(bank.users) ? bank.users : []).filter((account: any) => {
      if (activeRootUserIds.has(String(account.userId || "").toLowerCase())) return false;
      if (String(account.username || "").trim().toUpperCase() === "DEV" || account.tier === "OWNER" || account.enabled !== true ||
          account.status !== "ACTIVE" || account.provisioning || account.tier != null ||
          !account.userId || !account.staffId) return false;
      return profiles.some((profile: any) => profile &&
        String(profile.linkedUserId || "").toLowerCase() === String(account.userId).toLowerCase() &&
        String(profile.staffId || "").toLowerCase() === String(account.staffId).toLowerCase() &&
        String(profile.status || "").toUpperCase() === "ACTIVE");
    }).map((account: any) => ({ userId: account.userId, staffId: account.staffId, username: account.username,
      displayName: account.displayName || account.username }));
    const { data: roleDefinitions, error: roleDefinitionsError } = await db.from("downtime_roots_role_definitions")
      .select("role_key,display_name,visibility,description,capabilities,version,updated_at")
      .order("role_key");
    if (roleDefinitionsError) return json({ error: "Protected ROOTED role definitions are unavailable." }, 503);
    return json({ assignments: (assignments || []).map((assignment: any) => {
      const target: any = usersById.get(String(assignment.user_id).toLowerCase());
      return { userId: assignment.user_id, staffId: assignment.staff_id, rootsClass: assignment.roots_class,
        status: assignment.status, version: assignment.version, username: target?.username || "IDENTITY NOT FOUND",
        displayName: target?.displayName || target?.username || "Identity not found",
        assignedBy: assignment.assigned_by_username, createdAt: assignment.created_at,
        updatedAt: assignment.updated_at, revokedAt: assignment.revoked_at };
    }), eligibleUsers, roleDefinitions: roleDefinitions || [] });
  }

  if (action === "roots-manage") {
    const lifecycleAction = String(body.lifecycleAction || "").toUpperCase();
    const requestedClass = String(body.rootsClass || "").toUpperCase();
    if (!["ASSIGN", "RECLASSIFY", "REVOKE"].includes(lifecycleAction)) return json({ error: "Invalid ROOTS lifecycle action." }, 400);
    if (lifecycleAction === "ASSIGN") {
      if (requestedClass === "DEV1" && !rootCapabilities.canAssignDev1) return json({ error: "Only DEV may assign DEV1." }, 403);
      if (requestedClass === "ADMIN" && !rootCapabilities.canAssignAdmin) return json({ error: "Only DEV or DEV1 may assign protected ADMIN." }, 403);
      if (!["DEV1", "ADMIN"].includes(requestedClass)) return json({ error: "A DEV1 or ADMIN classification is required." }, 400);
    } else if (!rootCapabilities.canReclassifyRoots || !rootCapabilities.canRevokeRoots) {
      return json({ error: "Only DEV may reclassify or revoke protected ROOTS identities." }, 403);
    }
    const targetUserId = String(body.userId || "");
    const targetStaffId = String(body.staffId || "");
    if (!/^[0-9a-f-]{36}$/i.test(targetUserId) || !/^[0-9a-f-]{36}$/i.test(targetStaffId)) return json({ error: "Immutable USER and STAFF IDs are required." }, 400);
    const target = (Array.isArray(bank.users) ? bank.users : []).find((account: any) =>
      String(account.userId || "").toLowerCase() === targetUserId.toLowerCase());
    if (!target || String(target.username || "").trim().toUpperCase() === "DEV" || target.tier === "OWNER" ||
        target.enabled !== true || target.status !== "ACTIVE" || target.provisioning || target.tier != null ||
        String(target.staffId || "").toLowerCase() !== targetStaffId.toLowerCase()) {
      return json({ error: "Target must be an active canonical USER/STAFF pair and cannot be immutable DEV." }, 409);
    }
    const profiles = Object.values(bank.staff?.profiles || {}) as any[];
    const linkedProfile = profiles.find((profile: any) => profile &&
      String(profile.staffId || "").toLowerCase() === targetStaffId.toLowerCase() &&
      String(profile.linkedUserId || "").toLowerCase() === targetUserId.toLowerCase() &&
      String(profile.status || "").toUpperCase() === "ACTIVE");
    if (!linkedProfile) return json({ error: "A reciprocal active USER/STAFF link is required." }, 409);

    const { data: existingRoot, error: existingRootError } = await db.from("downtime_roots_assignments")
      .select("user_id,staff_id,roots_class,status,version").eq("user_id", targetUserId).maybeSingle();
    if (existingRootError) return json({ error: "Protected ROOTS registry is unavailable." }, 503);
    const targetAuthority = existingRoot?.status === "ACTIVE" ? String(existingRoot.roots_class) : null;
    if (!canInteractWithRootsTarget(rootsAuthority, targetAuthority)) return json({ error: "You cannot interact with this protected ROOTS identity." }, 403);
    if (lifecycleAction === "ASSIGN" && targetAuthority && targetAuthority !== requestedClass && rootsAuthority !== "DEV") {
      return json({ error: "Only DEV may reclassify an existing protected ROOTS identity." }, 403);
    }
    if (lifecycleAction === "RECLASSIFY" && (!existingRoot || existingRoot.status !== "ACTIVE")) return json({ error: "An active ROOTS assignment is required for reclassification." }, 409);
    if (lifecycleAction === "REVOKE" && (!existingRoot || existingRoot.status !== "ACTIVE")) return json({ error: "An active ROOTS assignment is required for revocation." }, 409);
    const expectedVersion = body.version == null ? 0 : Number(body.version);
    if (existingRoot && lifecycleAction !== "ASSIGN" && (expectedVersion === null || !Number.isInteger(expectedVersion) || expectedVersion < 1)) return json({ error: "A current ROOTS assignment version is required." }, 400);
    if (existingRoot && lifecycleAction === "ASSIGN" && existingRoot.status === "REVOKED" && (!Number.isInteger(expectedVersion) || expectedVersion < 1)) return json({ error: "A current ROOTS assignment version is required to restore this identity." }, 400);
    const { data: result, error: manageError } = await db.rpc("downtime_roots_manage_identity", {
      p_user_id: targetUserId,
      p_staff_id: targetStaffId,
      p_roots_class: lifecycleAction === "REVOKE" ? existingRoot?.roots_class : requestedClass,
      p_action: lifecycleAction,
      p_expected_version: expectedVersion,
      p_actor_user_id: user.userId,
      p_actor_username: String(user.username || ""),
      p_actor_display_name: String(user.displayName || user.username || ""),
    });
    if (manageError || !result) return json({ error: manageError?.message?.includes("ROOTS_ASSIGNMENT_VERSION_CONFLICT") ?
      "ROOTS assignment changed elsewhere. Refresh and try again." : manageError?.message || "ROOTS lifecycle operation failed." }, 409);
    return json({ ok: true, assignment: result });
  }

  if (action === "settings-state") {
    if (!canAccessYardHub && !isDevWithoutUserId) return json({ error: "WS PILOT access is not enabled for this account." }, 403);
    if (!canViewStaffDirectory) return json({ error: "Management VIEW permission is required to access the USER directory." }, 403);
    let [{ data: yardRoles, error: yardRolesError }, { data: roleAssignments, error: roleAssignmentsError }, { data: rolePermissions, error: rolePermissionsError }, { data: yardDepartmentsRead, error: yardDepartmentsError }] = await Promise.all([
      db.from("yard_roles").select("id,name,description,status,version,home_department_id").order("name"),
      db.from("yard_role_assignments").select("user_id,staff_id,yard_role_id,status,version,verified_at"),
      db.from("yard_role_department_permissions").select("yard_role_id,department,can_view,can_enter,can_edit,can_manage"),
      db.from("yard_departments").select("id,code,name,description,module,builtIn,sortOrder,status,version").order("sortOrder"),
    ]);
    if (yardRolesError || roleAssignmentsError || rolePermissionsError || yardDepartmentsError) return json({ error: "Canonical WORKSITE ROLE registry is unavailable." }, 503);
    // Round 4 flakiness fix: seed the departments HERE, server-side, the
    // moment any Staff Management viewer finds the table empty — never
    // leave it to whoever opens first, and never to a ROOTS-only client
    // call. A failed seed is returned as a visible departmentsSeedError
    // (never the misleading "not set up yet" message), and the next
    // settings-state read retries the seed. DEV has no immutable USER ID
    // until the one-time identity binding is done, so a DEV seed is
    // refused with that plain reason instead of failing silently.
    let yardDepartments: any = yardDepartmentsRead;
    let departmentsSeedError: string | null = null;
    if (!(yardDepartments || []).length) {
      try {
        if (!/^[0-9a-f-]{36}$/i.test(String(user.userId || ""))) throw new Error("DEV_NO_USER_ID");
        const { data: seeded, error: seedError } = await db.rpc("yard_department_ensure_seed", {
          p_actor_user_id: user.userId,
          p_actor_username: String(user.username),
          p_actor_display_name: String(user.displayName || user.username),
        });
        if (seedError || !seeded) throw new Error(seedError?.message || "Departments could not be set up.");
        const { data: reseeded, error: reseedError } = await db.from("yard_departments").select("id,code,name,description,module,builtIn,sortOrder,status,version").order("sortOrder");
        if (!reseedError) yardDepartments = reseeded;
        // The seed also assigns homes to roles that had none (and renames
        // a stored "Driver" to "Machine Operator/Driver") — re-read the
        // roles too, or this very response would still show the old homes.
        const { data: reseededRoles, error: reseedRolesError } = await db.from("yard_roles").select("id,name,description,status,version,home_department_id").order("name");
        if (!reseedRolesError && reseededRoles) yardRoles = reseededRoles;
      } catch (error) {
        departmentsSeedError = (error instanceof Error && error.message === "DEV_NO_USER_ID")
          ? "Departments could not be set up: the DEV account has no immutable USER ID yet — the one-time DEV identity binding is still open. Ask DEV1 or ADMIN to open Staff Management once, and departments will appear for everyone."
          : "Departments could not be set up: " + (error instanceof Error ? error.message : "unknown error") + " Open DEPARTMENTS again to retry.";
      }
    }
    const { data: rootsAssignmentsForDirectory, error: rootsDirectoryError } = await db.from("downtime_roots_assignments")
      .select("user_id,staff_id,roots_class,status,version");
    if (rootsDirectoryError) return json({ error: "Protected ROOTS registry is unavailable." }, 503);
    const rootAssignmentsByUser = new Map((rootsAssignmentsForDirectory || []).map((assignment: any) => [String(assignment.user_id).toLowerCase(), assignment]));
    const activeRootUserIds = new Set((rootsAssignmentsForDirectory || []).filter((assignment: any) => assignment.status === "ACTIVE").map((assignment: any) => String(assignment.user_id).toLowerCase()));
    // Round 4: every yardRoles entry carries its home department (id, code
    // and name) for ALL viewers, so the new-user picker, the staff form and
    // the STAFF workspace all group from the same data the DEPARTMENTS
    // screen manages. The Wagon/Lorry/RoRo Driver preset is display only
    // until DAILY exists: it is stored DRAFT, so it does not resolve — it is
    // listed here anyway with displayOnly so the picker can show it
    // disabled instead of hiding it.
    const departmentById = new Map((yardDepartments || []).map((department: any) => [String(department.id), department]));
    const withHome = (role: any) => {
      const home = departmentById.get(String(role.home_department_id || ""));
      return { ...role, homeDepartmentId: role.home_department_id || null, homeDepartmentCode: home?.code || null, homeDepartmentName: home?.name || null, displayOnly: String(role.name || "").trim() === "Wagon/Lorry/RoRo Driver" };
    };
    const assignableYardRoles = (yardRoles || []).filter((role: any) => {
      try { return Object.keys(resolveYardRolePermissions(role, rolePermissions || []).departments).length > 0; }
      catch { return false; }
    }).map(withHome);
    const displayOnlyYardRoles = (yardRoles || []).filter((role: any) =>
      String(role.name || "").trim() === "Wagon/Lorry/RoRo Driver" &&
      !(assignableYardRoles as any[]).some((assigned: any) => String(assigned.id) === String(role.id))).map(withHome);
    const roleByUser = new Map((roleAssignments || []).map((assignment: any) => [String(assignment.user_id).toLowerCase(), assignment]));
    return json({
      user: { ...safeUser(user), legacyTier, hubTier },
      // DEV1 and ADMIN are ROOTS role classifications on real USER/STAFF accounts, not separate identities. Keep them in the canonical USER directory; rootsClass marks their protected row and the existing edit guards remain in force.
      users: (Array.isArray(bank.users) ? bank.users : []).map((account: any) => {
        const assignment: any = roleByUser.get(String(account.userId || "").toLowerCase());
        return {
          ...safeUser(account),
          legacyTier: account.tier ? String(account.tier).toUpperCase() : null,
          hubTier: assignedHubTier(configRow.payload, account.username),
          provisioningState: account.provisioning?.stage || null,
          userId: account.userId || null,
          staffId: account.staffId || null,
          requestedYardRoleId: account.provisioning?.requestedYardRoleId || null,
          yardRoleId: assignment?.yard_role_id || account.yardRoleId || null,
          yardRoleVersion: assignment?.version || null,
          rootsClass: rootAssignmentsByUser.get(String(account.userId || "").toLowerCase())?.status === "ACTIVE" ? rootAssignmentsByUser.get(String(account.userId || "").toLowerCase())?.roots_class || null : null,
          rootsVersion: rootAssignmentsByUser.get(String(account.userId || "").toLowerCase())?.version || null,
          rootsStatus: rootAssignmentsByUser.get(String(account.userId || "").toLowerCase())?.status || null,
        };
      }).sort((a: any, b: any) => a.username.localeCompare(b.username)),
      yardRoles: [...assignableYardRoles, ...displayOnlyYardRoles],
      presetRolesMissing: rootCapabilities.canManageYardRoles && worksiteRolePresets.some(preset => !(yardRoles || []).some((role: any) => String(role.name || "").trim().toLowerCase() === preset.name.toLowerCase())),
      // Departments (DEPARTMENTS redesign, 7 Dec 2026): the DEPARTMENTS
      // screen lists these tiles, in sortOrder; each role's homeDepartmentId
      // says which tile it lives under. Round 4: Bulletin, Skips and
      // Booking have no tile (universal menu areas), so roles homed to one
      // of them count as UNASSIGNED too. The departments are seeded
      // server-side above when the table is empty; departmentsSeedError
      // carries a failed seed in plain words for the UI to show.
      departments: (yardDepartments || []).map((department: any) => {
        // Counts are computed here so every viewer sees true numbers: the
        // role catalogue itself stays ROOTS-only, but the tile counts do not.
        const homeRoles = (yardRoles || []).filter((role: any) => String(role.home_department_id || "") === String(department.id));
        const homeRoleIds = new Set(homeRoles.map((role: any) => String(role.id)));
        const assignedUsers = (roleAssignments || []).filter((assignment: any) => assignment.status === "ACTIVE" && homeRoleIds.has(String(assignment.yard_role_id)));
        return ({ id: department.id, code: department.code, name: department.name, description: department.description || "", module: department.module || null, builtIn: department.builtIn === true, sortOrder: Number(department.sortOrder || 0), status: department.status || "ACTIVE", version: Number(department.version || 0), roleCount: homeRoles.length, userCount: assignedUsers.length });
      }),
      unassignedRoleCount: (yardRoles || []).filter((role: any) => {
        if (!role.home_department_id) return true;
        const home = departmentById.get(String(role.home_department_id));
        return home ? ["Bulletin", "Skips", "Booking"].includes(String(home.code || "")) : true;
      }).length,
      departmentsSeedMissing: !(yardDepartments || []).length,
      departmentsSeedError,
      roleCatalogue: rootCapabilities.canManageYardRoles ? (yardRoles || []).map((role: any) => ({ ...role, homeDepartmentId: role.home_department_id || null, permissions: (rolePermissions || []).filter((row: any) => String(row.yard_role_id).toLowerCase() === String(role.id).toLowerCase()).map((row: any) => ({ department: row.department, can_view: row.can_view === true, can_enter: row.can_enter === true, can_edit: row.can_edit === true, can_manage: row.can_manage === true })) })) : [],
      rootsAuthority,
      canManageYardRoles: rootCapabilities.canManageYardRoles,
      canManageRoots: rootCapabilities.canBrowseRoots,
      userTiers: configRow.payload?.userTiers || {},
      centralVersion: Number(bankRow.version || 0),
      tierPermissions: normalizeTierPermissions(configRow.payload, configRow.payload, [...tierNames.filter(name => !(configRow.payload.retiredTiers || []).includes(name)), ...(Array.isArray(configRow.payload.customTiers) ? configRow.payload.customTiers : [])]),
      permissionVersion: Number(configRow.version),
      updatedBy: configRow.updated_by,
      updatedAt: configRow.updated_at,
      editableTiers: isRootAdmin(user, hubTier, legacyTier) ? [...tierNames.filter(name => !(configRow.payload.retiredTiers || []).includes(name)), ...(configRow.payload.customTiers || [])] : [...editableByAdmin],
      canManageCentralUsers,
      canManageStaffUsers: canManageStaffDirectory,
      canViewStaffUsers: canViewStaffDirectory,
      canManageUserAccounts: canManageStaffDirectory,
      canAssignUserRoles: canManageStaffDirectory,
    });
  }

  // Departments — seed (round 4): callable by any Staff Management viewer,
  // not ROOTS-only. settings-state already seeds server-side, so this is the
  // explicit retry when a seed failed; create/edit/remove stay ROOTS-only
  // behind the gate below. DEV still 409s here without an immutable USER ID
  // (one-time identity binding open) — the message says so in plain words.
  if (action === "department-seed") {
    if (!canViewStaffDirectory) return json({ error: "Management VIEW permission is required to access the USER directory." }, 403);
    if (!/^[0-9a-f-]{36}$/i.test(String(user.userId || ""))) return json({ error: "Departments could not be set up: the DEV account has no immutable USER ID yet — the one-time DEV identity binding is still open. Ask DEV1 or ADMIN to open Staff Management once, and departments will appear for everyone." }, 409);
    const { data: seeded, error: seedError } = await db.rpc("yard_department_ensure_seed", {
      p_actor_user_id: user.userId,
      p_actor_username: String(user.username),
      p_actor_display_name: String(user.displayName || user.username),
    });
    if (seedError || !seeded) return json({ error: seedError?.message || "Departments could not be set up." }, 409);
    return json({ ok: true, created: seeded.created || [], homesAssigned: seeded.homesAssigned || 0, renamed: seeded.renamed || [] });
  }

  if (!canAccessYardHub) return json({ error: "WS PILOT access is not enabled for this account." }, 403);
  if (!isProtectedRoot) return json({ error: "This WS PILOT administration action is restricted to protected ROOTS identities." }, 403);

  if (["save-user-tier", "remove-user-tier", "save-tier-settings"].includes(String(action))) {
    return json({ error: "Legacy WS PILOT tiers are retired. Configure canonical department permissions through WORKSITE ROLE." }, 410);
  }

  if (action === "yard-role-presets") {
    if (!rootCapabilities.canManageYardRoles) return json({ error: "Only protected ROOTS identities may create canonical Worksite Role definitions." }, 403);
    if (!/^[0-9a-f-]{36}$/i.test(String(user.userId || ""))) return json({ error: "Authenticated actor has no immutable USER ID." }, 409);
    const { data: ensured, error: ensureError } = await db.rpc("yard_role_ensure_presets", {
      p_presets: worksiteRolePresets,
      p_actor_user_id: user.userId,
      p_actor_username: String(user.username),
      p_actor_display_name: String(user.displayName || user.username),
    });
    if (ensureError || !ensured) return json({ error: ensureError?.message || "Preset Worksite Roles could not be saved." }, 409);
    return json({ ok: true, created: ensured.created || [] });
  }

  // Departments (DEPARTMENTS redesign, 7 Dec 2026). department-save and
  // department-remove sit behind the ROOTS gate above, like yard-role-save:
  // only DEV, DEV1 or ADMIN may create, edit or remove a department.
  // department-seed moved before that gate in round 4 (any Staff
  // Management viewer may seed/retry). department-repair-homes below is
  // ROOTS-only. Viewing the DEPARTMENTS list needs only the Staff
  // Management access settings-state already checks. The GitHub-native RPC
  // handlers in src/infrastructure/github-rpc-handlers.js hold the store
  // rules; this layer validates the request shape and names blockers in
  // plain language.
  if (action === "department-repair-homes") {
    if (!rootCapabilities.canManageYardRoles) return json({ error: "Only protected ROOTS identities may repair Worksite Role home departments." }, 403);
    if (!/^[0-9a-f-]{36}$/i.test(String(user.userId || ""))) return json({ error: "Authenticated actor has no immutable USER ID." }, 409);
    const { data: repaired, error: repairError } = await db.rpc("yard_department_repair_homes", {
      p_actor_user_id: user.userId,
      p_actor_username: String(user.username),
      p_actor_display_name: String(user.displayName || user.username),
    });
    if (repairError || !repaired) return json({ error: repairError?.message || "Worksite Role home departments could not be repaired." }, 409);
    return json({ ok: true, repaired: repaired.repaired || 0, renamed: repaired.renamed || [] });
  }

  if (action === "department-save") {
    if (!rootCapabilities.canManageYardRoles) return json({ error: "Only protected ROOTS identities may create or change departments." }, 403);
    if (!/^[0-9a-f-]{36}$/i.test(String(user.userId || ""))) return json({ error: "Authenticated actor has no immutable USER ID." }, 409);
    const departmentId = body.departmentId == null || body.departmentId === "" ? undefined : String(body.departmentId);
    if (departmentId && !/^[0-9a-f-]{36}$/i.test(departmentId)) return json({ error: "Department ID is invalid." }, 400);
    const expectedVersion = Number(body.version ?? 0);
    if (!Number.isInteger(expectedVersion) || expectedVersion < 0) return json({ error: "A valid department version is required." }, 400);
    const name = String(body.name || "").trim();
    const description = String(body.description || "").trim();
    // The code is the stable key: the client sends the name as the code on
    // create, and never sends a code on edit — codes never change.
    const code = departmentId ? undefined : name;
    const status = String(body.status || "ACTIVE").toUpperCase();
    if (!name || name.length > 80 || description.length > 500 || !["ACTIVE", "RETIRED"].includes(status)) {
      return json({ error: "Department name (80 characters or fewer) and description (500 characters or fewer) are required." }, 400);
    }
    const { data: saved, error: saveError } = await db.rpc("yard_department_save", {
      p_department_id: departmentId,
      p_expected_version: expectedVersion,
      p_name: name,
      p_description: description,
      p_code: code,
      p_status: status,
      p_actor_user_id: user.userId,
      p_actor_username: String(user.username),
      p_actor_display_name: String(user.displayName || user.username),
    });
    if (saveError || !saved) {
      if (saveError?.message?.includes("YARD_DEPARTMENT_VERSION_CONFLICT")) return json({ error: "Department changed elsewhere. Refresh and try again." }, 409);
      return json({ error: saveError?.message || "Department could not be saved." }, 409);
    }
    return json({ ok: true, department: saved });
  }

  if (action === "department-remove") {
    if (!rootCapabilities.canManageYardRoles) return json({ error: "Only protected ROOTS identities may remove departments." }, 403);
    if (!/^[0-9a-f-]{36}$/i.test(String(user.userId || ""))) return json({ error: "Authenticated actor has no immutable USER ID." }, 409);
    const departmentId = String(body.departmentId || "");
    if (!/^[0-9a-f-]{36}$/i.test(departmentId)) return json({ error: "Department ID is invalid." }, 400);
    // Name the blockers in plain language before the RPC refuses: the
    // roles in this department and the users assigned to them. The RPC
    // re-checks the same rule, so a race between this read and the removal
    // is still refused there.
    const [{ data: homeRoles, error: homeRolesError }, { data: homeAssignments, error: homeAssignmentsError }] = await Promise.all([
      db.from("yard_roles").select("id,name").eq("home_department_id", departmentId),
      db.from("yard_role_assignments").select("user_id,yard_role_id,status"),
    ]);
    if (homeRolesError || homeAssignmentsError) return json({ error: "Department removal could not be checked. Refresh and try again." }, 503);
    if ((homeRoles || []).length) {
      const usersById = new Map((Array.isArray(bank.users) ? bank.users : []).filter((account: any) => account.userId).map((account: any) => [String(account.userId).toLowerCase(), account.username]));
      const blockers = (homeRoles || []).map((role: any) => {
        const assigned = (homeAssignments || []).filter((assignment: any) => assignment.yard_role_id === role.id && assignment.status === "ACTIVE");
        const names = assigned.map((assignment: any) => usersById.get(String(assignment.user_id).toLowerCase()) || "UNKNOWN USER");
        return role.name + " (" + (names.length ? names.join(", ") : "no users assigned") + ")";
      });
      return json({ error: "Move or remove these Worksite Roles before removing this department: " + blockers.join("; ") + "." }, 409);
    }
    const { data: removed, error: removeError } = await db.rpc("yard_department_remove", {
      p_department_id: departmentId,
      p_actor_user_id: user.userId,
      p_actor_username: String(user.username),
      p_actor_display_name: String(user.displayName || user.username),
    });
    if (removeError || !removed) return json({ error: removeError?.message || "Department could not be removed." }, 409);
    return json({ ok: true, removed: removed.removed || null });
  }

  if (action === "yard-role-save") {
    if (!rootCapabilities.canManageYardRoles) return json({ error: "Only protected ROOTS identities may create or change canonical WORKSITE ROLE definitions." }, 403);
    if (!/^[0-9a-f-]{36}$/i.test(String(user.userId || ""))) return json({ error: "Authenticated actor has no immutable USER ID." }, 409);
    const roleId = String(body.roleId || crypto.randomUUID());
    if (!/^[0-9a-f-]{36}$/i.test(roleId)) return json({ error: "Canonical WORKSITE ROLE ID is invalid." }, 400);
    const expectedVersion = Number(body.version ?? 0);
    if (!Number.isInteger(expectedVersion) || expectedVersion < 0) return json({ error: "A valid WORKSITE ROLE version is required." }, 400);
    const name = String(body.name || "").trim();
    const description = String(body.description || "").trim();
    const status = String(body.status || "DRAFT").toUpperCase();
    const permissions = Array.isArray(body.permissions) ? body.permissions : null;
    if (!name || name.length > 80 || description.length > 500 || !["DRAFT", "ACTIVE", "RETIRED"].includes(status) || !permissions) {
      return json({ error: "WORKSITE ROLE name, description, status and department permission matrix are required." }, 400);
    }
    // Validate the matrix with the resolver's own level rule before calling
    // the RPC: only the five levels (OFF, READ ONLY, INPUT, EDIT, MANAGE) on
    // the five departments plus the optional Bulletin, Skips, Booking,
    // Vehicles and Drivers rows
    // may be stored.
    // A matrix that cannot resolve here can never resolve on read, so it is
    // refused with the exact department named instead of the RPC's generic
    // rejection. This does not weaken validation: EDIT and Bulletin remain
    // valid, and the in-repo GitHub-native handler accepts both.
    {
      const seenDepartments = new Set<string>();
      for (const row of permissions as any[]) {
        const department = String(row?.department || "").trim();
        if (!YARD_ROLE_DEPARTMENTS.includes(department as any) && department !== YARD_ROLE_BULLETIN_DEPARTMENT && department !== YARD_ROLE_SKIPS_DEPARTMENT && department !== YARD_ROLE_BOOKING_DEPARTMENT && department !== YARD_ROLE_VEHICLES_DEPARTMENT && department !== YARD_ROLE_DRIVERS_DEPARTMENT) return json({ error: "WORKSITE ROLE department is not in the approved department catalogue." }, 400);
        const departmentKey = department.toLocaleLowerCase("en-GB");
        if (seenDepartments.has(departmentKey)) return json({ error: "A WORKSITE ROLE can have only one permission record per department." }, 400);
        seenDepartments.add(departmentKey);
        for (const permission of ["can_view", "can_enter", "can_edit", "can_manage"] as const) {
          if (typeof row?.[permission] !== "boolean") return json({ error: "WORKSITE ROLE " + department + " permission must be an explicit boolean." }, 400);
        }
        try { resolveAccessLevel({ view: row.can_view, enter: row.can_enter, edit: row.can_edit, manage: row.can_manage }); }
        catch { return json({ error: "WORKSITE ROLE " + department + " permissions must map to OFF, READ ONLY, INPUT, EDIT or MANAGE." }, 400); }
      }
      const missingDepartments = (YARD_ROLE_DEPARTMENTS as readonly string[]).filter((department) => !seenDepartments.has(department.toLocaleLowerCase("en-GB")));
      if (missingDepartments.length) return json({ error: "WORKSITE ROLE must define exactly one access-level record for each approved department: " + missingDepartments.join(", ") }, 400);
    }
    // Full-matrix resolvability check (audit fix F): the per-row loop above
    // proves each row maps to a level, but only the resolver itself proves
    // the whole matrix resolves on read. Run it here with ACTIVE forced, so
    // a DRAFT role — the default for a new role — is not refused for its
    // status alone; a matrix the resolver rejects is refused instead, with
    // the resolver's own reason. Saving DRAFT or RETIRED with assignees is
    // still allowed here; the client warns before doing that (see R5).
    try {
      resolveYardRolePermissions(
        { id: roleId, name, status: "ACTIVE" },
        (permissions as any[]).map((row: any) => ({ yard_role_id: roleId, department: row.department, can_view: row.can_view, can_enter: row.can_enter, can_edit: row.can_edit, can_manage: row.can_manage })),
      );
    } catch (error) {
      return json({ error: error instanceof Error ? error.message : "WORKSITE ROLE permission matrix cannot be resolved." }, 400);
    }
    // Duplicate role names are rejected (audit fix R7): the assign dropdown
    // shows the name only, so two roles with the same name are
    // indistinguishable when assigning. Comparison is case-insensitive; the
    // role being edited keeps its own name.
    const { data: existingRoles, error: existingRolesError } = await db.from("yard_roles").select("id,name");
    if (existingRolesError) return json({ error: "Canonical WORKSITE ROLE registry is unavailable." }, 503);
    if ((existingRoles || []).some((role: any) => String(role.id) !== roleId && String(role.name || "").trim().toLowerCase() === name.toLowerCase())) {
      return json({ error: "A WORKSITE ROLE named " + name + " already exists. Choose a different name." }, 400);
    }
    // The role's home department (DEPARTMENTS redesign, 7 Dec 2026): the
    // department tile the role lives under, or null for UNASSIGNED. The
    // RPC checks the id names a department record that exists.
    const homeDepartmentId = body.homeDepartmentId == null || body.homeDepartmentId === "" ? null : String(body.homeDepartmentId);
    if (homeDepartmentId && !/^[0-9a-f-]{36}$/i.test(homeDepartmentId)) return json({ error: "Home department is invalid." }, 400);
    const { data: saved, error: saveError } = await db.rpc("yard_role_save_definition", {
      p_role_id: roleId,
      p_expected_version: expectedVersion,
      p_name: name,
      p_description: description,
      p_status: status,
      p_permissions: permissions,
      p_home_department_id: homeDepartmentId,
      p_actor_user_id: user.userId,
      p_actor_username: String(user.username),
      p_actor_display_name: String(user.displayName || user.username),
    });
    if (saveError || !saved) {
      if (saveError?.message?.includes("YARD_ROLE_VERSION_CONFLICT")) return json({ error: "WORKSITE ROLE changed elsewhere. Refresh and try again." }, 409);
      // The role-definition check is the in-repo GitHub-native handler
      // (src/infrastructure/github-rpc-handlers.js, yard_role_save_definition):
      // the live app never calls the settings service directly for role saves — the Pages build
      // routes the RPC to that handler in the browser. Preserve its message
      // verbatim. It accepts five to ten permission rows (the five core
      // departments plus the optional Bulletin, Skips, Booking, Vehicles and Drivers rows)
      // and the EDIT level, so a
      // rejection here means the definition itself is invalid, not that EDIT
      // or Bulletin is unsupported. The old "try saving with no EDIT" advice
      // is removed: it could never distinguish anything, because the client
      // always sends ten rows.
      const rpcMessage = saveError?.message || "WORKSITE ROLE definition could not be saved.";
      if (rpcMessage.toLowerCase().includes("invalid worksite role definition")) return json({ error: "Role-definition check rejected this save: " + rpcMessage + " The check accepts the EDIT level and the optional Bulletin, Skips, Booking, Vehicles and Drivers rows. Re-check the matrix — five core departments, each exactly once, every flag an explicit boolean — and try again." }, 409);
      return json({ error: rpcMessage }, 409);
    }
    return json({ ok: true, role: saved });
  }

  if (action === "assign-user-role") {
    if (!rootCapabilities.canManageYardRoles && !canManageStaffDirectory) return json({ error: "Management MANAGE or protected ROOTS authority is required to assign a WORKSITE ROLE." }, 403);
    const targetUserId = String(body.userId || "");
    const yardRoleId = String(body.yardRoleId || "");
    if (!/^[0-9a-f-]{36}$/i.test(targetUserId)) return json({ error: "Immutable USER ID required." }, 400);
    if (!/^[0-9a-f-]{36}$/i.test(yardRoleId)) return json({ error: "A canonical WORKSITE ROLE ID is required." }, 400);
    if (!/^[0-9a-f-]{36}$/i.test(String(user.userId || ""))) return json({ error: "Authenticated actor has no immutable USER ID." }, 409);
    const target = (Array.isArray(bank.users) ? bank.users : []).find((account: any) =>
      String(account.userId || "").toLowerCase() === targetUserId.toLowerCase()
    );
    if (!target) return json({ error: "Central USER account not found." }, 404);
    const [{ data: targetRoots, error: targetRootsError }, { data: devBootstrap, error: devBootstrapError }] = await Promise.all([
      db.from("downtime_roots_assignments").select("roots_class,status").eq("user_id", targetUserId).maybeSingle(),
      db.from("downtime_roots_bootstrap").select("user_id").eq("singleton", true).maybeSingle(),
    ]);
    if (targetRootsError || devBootstrapError) return json({ error: "Protected ROOTS registry is unavailable." }, 503);
    const targetRootsAuthority = targetRoots?.status === "ACTIVE" ? String(targetRoots.roots_class || "") : null;
    const isImmutableDevTarget = String(devBootstrap?.user_id || "").toLowerCase() === targetUserId.toLowerCase();
    const managerAssignsOrdinaryUser = !isProtectedRoot && canManageStaffDirectory && !targetRoots && !isImmutableDevTarget;
    if (managerAssignsOrdinaryUser && String(targetUserId).toLowerCase() === String(user.userId).toLowerCase()) {
      return json({ error: "Management MANAGE cannot assign a WORKSITE ROLE to its own USER identity." }, 403);
    }
    if (!managerAssignsOrdinaryUser && !canAssignYardRoleToTarget(rootsAuthority, targetRootsAuthority, isImmutableDevTarget)) {
      return json({ error: targetRootsAuthority ? "Only DEV may assign or change a WORKSITE ROLE for another protected ROOTS identity." : "The immutable DEV identity cannot receive an ordinary WORKSITE ROLE." }, 403);
    }
    const isPending = target.provisioning?.stage === "YARD_ROLE_PENDING";
    if (isPending && target.provisioning.requestedYardRoleId !== yardRoleId) return json({ error: "Selected WORKSITE ROLE does not match the provisioned request." }, 409);
    if (!isPending && (target.enabled !== true || target.status !== "ACTIVE" || !target.staffId)) return json({ error: "Only an active linked USER can receive a direct WORKSITE ROLE reassignment." }, 409);
    const profiles = Object.values(bank.staff?.profiles || {}) as any[];
    const linkedProfile = profiles.find((profile: any) =>
      profile && String(profile.staffId || "").toLowerCase() === String(target.staffId || "").toLowerCase() &&
      String(profile.linkedUserId || "").toLowerCase() === String(target.userId || "").toLowerCase()
    );
    const expectedStaffStatus = isPending ? "PROVISIONING" : "ACTIVE";
    if (!linkedProfile || String(linkedProfile.status || "").toUpperCase() !== expectedStaffStatus) {
      return json({ error: "The USER and STAFF identities must have a reciprocal linked profile in the expected lifecycle state." }, 409);
    }
    const { data: role, error: roleError } = await db.from("yard_roles").select("id,name,description,status").eq("id", yardRoleId).maybeSingle();
    const { data: permissions, error: permissionsError } = await db.from("yard_role_department_permissions").select("yard_role_id,department,can_view,can_enter,can_edit,can_manage").eq("yard_role_id", yardRoleId);
    if (roleError || permissionsError || !role) return json({ error: "Selected canonical WORKSITE ROLE is unavailable." }, 409);
    // Round 4: Wagon/Lorry/RoRo Driver is display only until DAILY exists.
    // It is stored DRAFT, so the ACTIVE check below would refuse it anyway;
    // this names the reason in plain words instead of "unavailable".
    if (String(role.name || "").trim() === "Wagon/Lorry/RoRo Driver") return json({ error: "Wagon/Lorry/RoRo Driver is display only until DAILY (daily check sheets) exists. It cannot be assigned to a user yet." }, 409);
    if (String(role.status || "").toUpperCase() !== "ACTIVE") return json({ error: "Selected canonical WORKSITE ROLE is unavailable." }, 409);
    let resolvedTargetRole: any;
    try { resolvedTargetRole = resolveYardRolePermissions(role, permissions || []); }
    catch (error) { return json({ error: error instanceof Error ? error.message : "WORKSITE ROLE permission matrix is invalid." }, 409); }
    if (managerAssignsOrdinaryUser) {
      const requestedModuleRights = resolveYardRoleModulePermissions(resolvedTargetRole);
      for (const [department, requestedRights] of Object.entries(requestedModuleRights) as Array<[string, any]>) {
        const actorRights = actorModuleRights[department] || {};
        for (const capability of ["view", "enter", "edit", "manage"]) {
          if (requestedRights[capability] === true && actorRights[capability] !== true) {
            return json({ error: "Management MANAGE may only assign WORKSITE ROLES whose department permissions do not exceed the assigning user's own authority." }, 403);
          }
        }
      }
    }

    let assignment: any = null, assignmentError: any = null;
    if (!isPending && Number.isInteger(Number(body.assignmentVersion)) && Number(body.assignmentVersion) > 0) {
      const reassigned = await db.rpc("yard_role_reassign_user", {
        p_user_id: target.userId,
        p_staff_id: target.staffId,
        p_yard_role_id: yardRoleId,
        p_expected_version: Number(body.assignmentVersion),
        p_actor_user_id: user.userId,
        p_actor_username: String(user.username),
        p_actor_display_name: String(user.displayName || user.username),
      });
      assignment = reassigned.data; assignmentError = reassigned.error;
    } else {
      const assigned = await db.rpc("yard_role_assign_user", {
        p_user_id: target.userId,
        p_staff_id: target.staffId,
        p_yard_role_id: yardRoleId,
        p_actor_user_id: user.userId,
        p_actor_username: String(user.username),
        p_actor_display_name: String(user.displayName || user.username),
      });
      assignment = assigned.data; assignmentError = assigned.error;
    }
    if (assignmentError || !assignment) return json({ error: assignmentError?.message?.includes("YARD_ROLE_ASSIGNMENT_VERSION_CONFLICT") ? "WORKSITE ROLE assignment changed elsewhere. Refresh and try again." : assignmentError?.message || "Canonical WORKSITE ROLE assignment failed." }, 409);
    return json({ ok: true, assignment });
  }

  if (action === "save-user-tier") {
    const targetUsername = String(body.username || "").trim();
    const nextTier = String(body.tier || "").toUpperCase();
    if (!targetUsername || targetUsername.length > 32 || !/^[A-Za-z0-9_.-]{2,32}$/.test(targetUsername)) {
      return json({ error: "Valid username required." }, 400);
    }
    const customTierNames = Array.isArray(configRow.payload.customTiers) ? configRow.payload.customTiers : [];
    const retiredTierNames = Array.isArray(configRow.payload.retiredTiers) ? configRow.payload.retiredTiers : [];
    if ((!tierNames.includes(nextTier as any) || retiredTierNames.includes(nextTier)) && !customTierNames.includes(nextTier)) return json({ error: "Unknown WS PILOT tier." }, 400);
    if (customTierNames.includes(nextTier) && !isRootAdmin(user, hubTier, legacyTier)) return json({ error: "Only DEV / DEVACC may assign custom WS PILOT tiers." }, 403);
    const target = (Array.isArray(bank.users) ? bank.users : []).find((account: any) =>
      String(account.username || "").toLowerCase() === targetUsername.toLowerCase()
    );
    if (!target) return json({ error: "Central user account not found." }, 404);
    if (target.provisioning || target.yardRoleId) return json({ error: "Canonical WORKSITE ROLE identities cannot be assigned legacy WS PILOT tiers." }, 409);
    const targetLegacyTier = String(target.tier || "USER").toUpperCase();
    if (targetLegacyTier === "OWNER" && nextTier !== "OWNER") {
      return json({ error: "The DEV root account must remain assigned to the OWNER WS PILOT tier." }, 403);
    }
    const root = isRootAdmin(user, hubTier, legacyTier);
    const previousTier = assignedHubTier(configRow.payload, target.username);
    if (!root && String(target.username).toLowerCase() === String(user.username).toLowerCase() && nextTier !== previousTier) {
      return json({ error: "Administrators cannot change their own WS PILOT tier." }, 403);
    }
    if (!root && !editableByAdmin.includes(nextTier as any) && nextTier !== previousTier) {
      return json({ error: "ADMIN may assign only MANAGER, SUPERVISOR, USER and SPECTATOR WS PILOT tiers." }, 403);
    }
    if (nextTier === "OWNER" && targetLegacyTier !== "OWNER") {
      return json({ error: "DEV is the only OWNER WS PILOT account." }, 403);
    }
    if (nextTier === "DEVACC" && previousTier !== "DEVACC" && !isRootDev(user, legacyTier)) {
      return json({ error: "Only root DEV may assign the DEVACC WS PILOT tier." }, 403);
    }
    if (["DEVACC", "OWNER", "ADMIN"].includes(previousTier) && target.username !== user.username && !root) {
      return json({ error: "Protected WS PILOT account." }, 403);
    }
    const expectedVersion = Number(body.version);
    if (!Number.isInteger(expectedVersion) || expectedVersion !== Number(configRow.version)) {
      return json({ error: "WS PILOT permissions changed elsewhere. Refresh and try again." }, 409);
    }
    const nextPayload = structuredClone(configRow.payload);
    nextPayload.userTiers = nextPayload.userTiers && typeof nextPayload.userTiers === "object" ? nextPayload.userTiers : {};
    nextPayload.userTiers[String(target.username).toLowerCase()] = nextTier;
    const { data: savedVersion, error: saveError } = await db.rpc("yard_hub_save_tier_settings", {
      p_expected_version: expectedVersion,
      p_next_payload: nextPayload,
      p_actor: String(user.username),
    });
    if (saveError) return json({ error: "Unable to save WS PILOT user tier assignment." }, 503);
    if (!savedVersion) return json({ error: "WS PILOT permissions changed elsewhere. Refresh and try again." }, 409);
    return json({ ok: true, previousTier, tier: nextTier, version: Number(savedVersion) });
  }

  if (action === "remove-user-tier") {
    const targetUsername = String(body.username || "").trim();
    if (!targetUsername) return json({ error: "Username required." }, 400);
    const target = (Array.isArray(bank.users) ? bank.users : []).find((account: any) =>
      String(account.username || "").toLowerCase() === targetUsername.toLowerCase()
    );
    if (!target) return json({ error: "Central user account not found." }, 404);
    if (target.provisioning || target.yardRoleId) return json({ error: "Canonical WORKSITE ROLE identities cannot have legacy WS PILOT tier assignments removed." }, 409);
    const root = isRootAdmin(user, hubTier, legacyTier);
    if (!root && !editableByAdmin.includes(assignedHubTier(configRow.payload, target.username) as any)) {
      return json({ error: "ADMIN cannot remove protected WS PILOT tier assignments." }, 403);
    }
    if (String(target.username).trim().toUpperCase() === "DEV" || String(target.tier || "").toUpperCase() === "OWNER") return json({ error: "The DEV OWNER assignment cannot be removed." }, 403);
    if (!root && String(target.username).toLowerCase() === String(user.username).toLowerCase()) {
      return json({ error: "Administrators cannot remove their own WS PILOT tier assignment." }, 403);
    }
    const expectedVersion = Number(body.version);
    if (!Number.isInteger(expectedVersion) || expectedVersion !== Number(configRow.version)) {
      return json({ error: "WS PILOT permissions changed elsewhere. Refresh and try again." }, 409);
    }
    const nextPayload = structuredClone(configRow.payload);
    nextPayload.userTiers = nextPayload.userTiers && typeof nextPayload.userTiers === "object" ? nextPayload.userTiers : {};
    delete nextPayload.userTiers[String(target.username).toLowerCase()];
    const { data: savedVersion, error: saveError } = await db.rpc("yard_hub_save_tier_settings", {
      p_expected_version: expectedVersion,
      p_next_payload: nextPayload,
      p_actor: String(user.username),
    });
    if (saveError) return json({ error: "Unable to remove WS PILOT user tier assignment." }, 503);
    if (!savedVersion) return json({ error: "WS PILOT permissions changed elsewhere. Refresh and try again." }, 409);
    return json({ ok: true, version: Number(savedVersion) });
  }

  if (action === "save-tier-settings") {
    const expectedVersion = Number(body.version);
    if (!Number.isInteger(expectedVersion) || expectedVersion !== Number(configRow.version)) {
      return json({ error: "WS PILOT permissions changed elsewhere. Refresh and try again." }, 409);
    }
    const incomingPayload = body.payload as Record<string, any> | undefined;
    const incomingCustomTiers = Array.isArray(incomingPayload?.customTiers) ? incomingPayload.customTiers : [];
    const incomingRetiredTiers = Array.isArray(incomingPayload?.retiredTiers) ? incomingPayload.retiredTiers : [];
    const rootAdmin = isRootAdmin(user, hubTier, legacyTier);
    const activeTierNames = [...tierNames.filter(name => !incomingRetiredTiers.includes(name)), ...incomingCustomTiers];
    // OWNER and DEVACC permission profiles are immutable at the API boundary, not only in the UI.
    const editableRoles = rootAdmin ? activeTierNames.filter(name => !["OWNER", "DEVACC"].includes(name)) : editableByAdmin.filter(name => activeTierNames.includes(name));
    if (!rootAdmin && JSON.stringify(incomingCustomTiers) !== JSON.stringify(configRow.payload.customTiers || [])) return json({ error: "Only DEV / DEVACC may create or change custom tiers." }, 403);
    const currentCustomTiers = Array.isArray(configRow.payload.customTiers) ? configRow.payload.customTiers : [];
    const currentRetiredTiers = Array.isArray(configRow.payload.retiredTiers) ? configRow.payload.retiredTiers : [];
    if (!rootAdmin && JSON.stringify(incomingRetiredTiers) !== JSON.stringify(currentRetiredTiers)) return json({ error: "Only DEV / DEVACC may remove built-in tiers." }, 403);
    const removedBuiltInTiers = tierNames.filter(name => !["OWNER", "DEVACC"].includes(name) && !currentRetiredTiers.includes(name) && incomingRetiredTiers.includes(name));
    const removedCustomTiers = currentCustomTiers.filter((name: string) => !incomingCustomTiers.includes(name));
    if (removedCustomTiers.length && !rootAdmin) return json({ error: "Only DEV / DEVACC may remove custom tiers." }, 403);
    const assignedUsers = configRow.payload.userTiers && typeof configRow.payload.userTiers === "object" ? configRow.payload.userTiers : {};
    const removedTierNames = [...removedCustomTiers, ...removedBuiltInTiers];
    const assignedToRemovedTier = Object.entries(assignedUsers).find(([, assigned]) => removedTierNames.includes(String(assigned).toUpperCase()));
    if (assignedToRemovedTier) return json({ error: "Reassign every user from " + String(assignedToRemovedTier[1]) + " before deleting that tier." }, 409);
    let nextPayload: any;
    try {
      nextPayload = normalizeTierPermissions(body.payload, configRow.payload, editableRoles);
    } catch (error) {
      return json({ error: error instanceof Error ? error.message : "Invalid tier permissions." }, 400);
    }
    const { data: savedVersion, error: saveError } = await db.rpc("yard_hub_save_tier_settings", {
      p_expected_version: expectedVersion,
      p_next_payload: nextPayload,
      p_actor: String(user.username),
    });
    if (saveError) return json({ error: "Unable to save WS PILOT permissions." }, 503);
    if (!savedVersion) return json({ error: "WS PILOT permissions changed elsewhere. Refresh and try again." }, 409);
    return json({ ok: true, version: Number(savedVersion) });
  }

  return json({ error: "Unknown WS PILOT settings action." }, 400);
});

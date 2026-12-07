/**
 * Canonical ordinary WORKSITE ROLE access resolver.
 * Each department receives exactly one of five hierarchical access levels:
 * OFF, READ ONLY, INPUT, EDIT or MANAGE. EDIT grants view + enter + edit
 * (edit existing records) without manage (no deleting records, no managing
 * presets/settings, no assigning roles or the daily operator, no approving).
 * ROOTS classifications are handled by a separate authorization layer.
 */
export const YARD_ROLE_PERMISSION_KEYS = Object.freeze(["view", "enter", "edit", "manage"]);
export const YARD_ROLE_ACCESS_LEVELS = Object.freeze(["OFF", "READ ONLY", "INPUT", "EDIT", "MANAGE"]);
export const YARD_ROLE_DEPARTMENTS = Object.freeze(["SCPL", "R&M", "Management", "SCFL", "Traffic"]);
/** Bulletin Board is an optional sixth access row. It is never required, so
 * existing roles with only the five department rows keep resolving. Its level
 * uses the same four flags; MANAGE on Bulletin also approves purchase
 * requests (there is no separate approve flag in this model). */
export const YARD_ROLE_BULLETIN_DEPARTMENT = "Bulletin";
/** SKIPS and BOOKING are optional seventh/eighth access rows (DESIGN §5).
 * Like Bulletin they are never required, so existing roles with only the
 * five department rows (or five + Bulletin) keep resolving. Unlike Bulletin,
 * a role stored WITHOUT a Skips/Booking row resolves to OFF, not INPUT
 * (DESIGN §5.3 / D4): the safe default — no existing role, including an
 * existing Manager role, silently gains skip or booking rights until a
 * manager re-saves that role in DEPARTMENTS. */
export const YARD_ROLE_SKIPS_DEPARTMENT = "Skips";
export const YARD_ROLE_BOOKING_DEPARTMENT = "Booking";
/** VEHICLE MANAGEMENT is an optional ninth access row, same rule as
 * Skips/Booking: never required, and a role stored WITHOUT a Vehicles row
 * resolves to OFF — no existing role silently gains vehicle rights until
 * a manager re-saves that role in DEPARTMENTS. No preset level is
 * seeded for it. */
export const YARD_ROLE_VEHICLES_DEPARTMENT = "Vehicles";
/** Drivers is an optional tenth access row (DEPARTMENTS redesign, 7 Dec
 * 2026): never required, and a role stored WITHOUT a Drivers row resolves
 * to OFF, like Skips/Booking/Vehicles. Drivers is NOT a core department —
 * the five core rows remain the required ones. Drivers is a grouping
 * department too: the Driver role lives under it. Any further
 * user-created department is grouping-only and NEVER adds a matrix row,
 * so the access catalogue stays exactly these ten codes. */
export const YARD_ROLE_DRIVERS_DEPARTMENT = "Drivers";
/** The full access catalogue, in tile order: the five core departments,
 * then the five optional rows. One row per code, never more. */
export const YARD_ROLE_ACCESS_DEPARTMENTS = Object.freeze(["SCPL", "R&M", "Management", "SCFL", "Traffic", "Bulletin", "Skips", "Booking", "Vehicles", "Drivers"]);
/** Department-to-application mapping. A null value means no module is connected. */
export const YARD_ROLE_DEPARTMENT_MODULES = Object.freeze({
  SCPL: "DOWNTIME",
  "R&M": "R&M",
  Management: "Staff & Management",
  SCFL: null,
  Traffic: "GATELOG",
  Bulletin: "Bulletin Board",
  Skips: "SKIP MANAGEMENT",
  Booking: "BOOKING",
  Vehicles: "VEHICLE MANAGEMENT",
  // Drivers shares its module with Vehicles: both rows feed VEHICLE
  // MANAGEMENT, and resolveYardRoleModulePermissions merges them (a role
  // with Vehicles EDIT and Drivers OFF still opens vehicles — the OFF row
  // must never switch the module off).
  Drivers: "VEHICLE MANAGEMENT",
});

/** Project department permissions onto connected modules without crossing access domains.
 * Two departments may share one module (Vehicles and Drivers both feed
 * VEHICLE MANAGEMENT): their flags are merged, so the stronger row wins
 * per capability and an OFF row never switches a module off. Every other
 * module still has exactly one department, so merging changes nothing
 * for it. */
export function resolveYardRoleModulePermissions(resolvedRole) {
  if (!isObject(resolvedRole) || !isObject(resolvedRole.departments)) {
    throw new Error("A resolved canonical WORKSITE ROLE is required to map module permissions.");
  }
  const modules = Object.create(null);
  for (const [department, module] of Object.entries(YARD_ROLE_DEPARTMENT_MODULES)) {
    if (!module) continue;
    const permissions = resolvedRole.departments[department];
    if (!isObject(permissions)) {
      // Bulletin is optional: a role without a Bulletin row is given INPUT
      // by resolveYardRolePermissions, so this skip is only a safety net for
      // roles resolved elsewhere — it must never fail the whole lookup.
      // Skips, Booking, Vehicles and Drivers are optional the same way
      // (their missing-row default is OFF, not INPUT — see below); a role
      // without those rows simply has no SKIPS/BOOKING/VEHICLES rights.
      if (department === "Bulletin" || department === "Skips" || department === "Booking" || department === "Vehicles" || department === "Drivers") continue;
      throw new Error("WORKSITE ROLE module mapping is missing its " + department + " department permissions.");
    }
    const existing = modules[module];
    if (!existing) { modules[module] = permissions; continue; }
    const merged = {
      view: existing.view === true || permissions.view === true,
      enter: existing.enter === true || permissions.enter === true,
      edit: existing.edit === true || permissions.edit === true,
      manage: existing.manage === true || permissions.manage === true,
    };
    merged.level = resolveAccessLevel(merged);
    modules[module] = Object.freeze(merged);
  }
  return Object.freeze(modules);
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isObject = (value) => value !== null && typeof value === "object" && !Array.isArray(value);

// Exported for server-side save validation (yard-hub-settings-api
// yard-role-save): a matrix that cannot map to a level here must
// never reach the yard_role_save_definition RPC.
export function resolveAccessLevel(permissions) {
  const { view, enter, edit, manage } = permissions;
  if (!view && !enter && !edit && !manage) return "OFF";
  if (view && !enter && !edit && !manage) return "READ ONLY";
  if (view && enter && !edit && !manage) return "INPUT";
  if (view && enter && edit && !manage) return "EDIT";
  if (view && enter && edit && manage) return "MANAGE";
  throw new Error("WORKSITE ROLE department permissions must map to OFF, READ ONLY, INPUT, EDIT or MANAGE.");
}

export function resolveYardRolePermissions(role, permissionRows = []) {
  if (!isObject(role) || !UUID_PATTERN.test(String(role.id || ""))) throw new Error("A canonical WORKSITE ROLE with an immutable UUID is required.");
  if (String(role.status || "").toUpperCase() !== "ACTIVE") throw new Error("WORKSITE ROLE is not active.");
  const roleName = String(role.name || "").trim();
  if (!roleName || roleName.length > 80) throw new Error("WORKSITE ROLE name is invalid.");
  if (!Array.isArray(permissionRows)) throw new Error("WORKSITE ROLE department permissions must be an array.");
  const departments = Object.create(null), seen = new Set();
  for (const row of permissionRows) {
    if (!isObject(row)) throw new Error("WORKSITE ROLE department permission record is invalid.");
    if (String(row.yard_role_id || row.yardRoleId || "").toLowerCase() !== String(role.id).toLowerCase()) continue;
    const department = String(row.department || "").trim(), key = department.toLocaleLowerCase("en-GB");
    // A row for a department outside the ten-code catalogue is ignored,
    // not an error: a removed grouping department never had a matrix row,
    // and a stale row (for example one written before the catalogue grew)
    // must not lock every user of the role out of all modules. Only the
    // four flags of a KNOWN department are ever resolved, and a
    // non-hierarchical combination still throws below.
    if (!YARD_ROLE_ACCESS_DEPARTMENTS.includes(department)) continue;
    if (seen.has(key)) throw new Error("A WORKSITE ROLE can have only one permission record per department.");
    const permissions = {};
    for (const permission of YARD_ROLE_PERMISSION_KEYS) {
      const field = "can_" + permission;
      if (typeof row[field] !== "boolean") throw new Error("WORKSITE ROLE " + permission + " permission must be an explicit boolean.");
      permissions[permission] = row[field];
    }
    permissions.level = resolveAccessLevel(permissions);
    seen.add(key); departments[department] = Object.freeze(permissions);
  }
  const missing = YARD_ROLE_DEPARTMENTS.filter((department) => !seen.has(department.toLocaleLowerCase("en-GB")));
  if (missing.length) throw new Error("WORKSITE ROLE must define exactly one access-level record for each approved department: " + missing.join(", "));
  // Main Operator supervises DOWNTIME: a Worksite Role named "Main Operator" always
  // carries SCPL MANAGE, even when its stored permission matrix still says INPUT.
  // User decision 3 Dec 2026: Main Operator needs edit + manage Downtime access.
  // The preset in yard-hub-settings-api seeds new roles with MANAGE; this override
  // is what makes it apply to the existing LCTEST role, whose matrix is stored
  // data and is not rewritten by the preset.
  if (roleName.toLocaleLowerCase("en-GB") === "main operator") {
    departments.SCPL = Object.freeze({ view: true, enter: true, edit: true, manage: true, level: "MANAGE" });
  }
  // Bulletin Board is an optional sixth row, added after most roles were
  // created. A role stored without a Bulletin row resolves to INPUT (view
  // and add) — the same level every preset role gets (PR #26) — instead of
  // silently having no board rights at all. MANAGE is never granted by
  // default; it must be set explicitly in DEPARTMENTS.
  if (!departments.Bulletin) departments.Bulletin = Object.freeze({ view: true, enter: true, edit: false, manage: false, level: "INPUT" });
  // SKIPS and BOOKING default to OFF when no row is stored (DESIGN §5.3):
  // an existing role gains nothing here until it is re-saved. MANAGE is
  // never granted by default; it must be set explicitly in DEPARTMENTS.
  if (!departments.Skips) departments.Skips = Object.freeze({ view: false, enter: false, edit: false, manage: false, level: "OFF" });
  if (!departments.Booking) departments.Booking = Object.freeze({ view: false, enter: false, edit: false, manage: false, level: "OFF" });
  if (!departments.Vehicles) departments.Vehicles = Object.freeze({ view: false, enter: false, edit: false, manage: false, level: "OFF" });
  // Drivers defaults to OFF when no row is stored, like Skips/Booking/
  // Vehicles: no existing role gains Drivers rights until it is re-saved.
  if (!departments.Drivers) departments.Drivers = Object.freeze({ view: false, enter: false, edit: false, manage: false, level: "OFF" });
  return Object.freeze({ yardRoleId: role.id, name: roleName, departments: Object.freeze({ ...departments }) });
}

/** Ordinary role permissions only; ROOTS authority must be evaluated separately. */
export function canYardRolePerform(resolvedRole, department, action) {
  if (!isObject(resolvedRole) || !isObject(resolvedRole.departments)) return false;
  const key = Object.keys(resolvedRole.departments).find((name) => name.toLocaleLowerCase("en-GB") === String(department || "").trim().toLocaleLowerCase("en-GB"));
  if (!key) return false;
  const p = resolvedRole.departments[key], a = String(action || "").toUpperCase();
  if (["VIEW", "READ"].includes(a)) return p.view === true;
  if (["ADD", "ENTER", "CREATE", "SUBMIT"].includes(a)) return p.enter === true;
  if (["EDIT", "UPDATE"].includes(a)) return p.edit === true;
  if (["REMOVE", "DELETE", "MANAGE"].includes(a)) return p.manage === true;
  // APPROVE has no separate flag in this model: approving a purchase request
  // is a MANAGE action on the Bulletin Board.
  if (["APPROVE"].includes(a)) return p.manage === true;
  return false;
}

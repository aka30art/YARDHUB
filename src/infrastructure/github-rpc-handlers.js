const id = () => globalThis.crypto?.randomUUID?.() || ("id-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 12));
// The five core departments every canonical WORKSITE ROLE must define.
// Bulletin (PR #26) is an optional sixth row, Skips and Booking optional
// seventh/eighth rows, Vehicles an optional ninth row and Drivers an
// optional tenth row (DEPARTMENTS redesign, 7 Dec 2026): the client
// always sends ten rows, and a stored five- to nine-row role keeps
// resolving because the resolver defaults a missing Bulletin row to INPUT
// and missing Skips/Booking/Vehicles/Drivers rows to OFF. Every length
// check below must therefore accept five to ten rows
// and require the five core departments, never exactly five rows.
const CORE_YARD_ROLE_DEPARTMENTS = ["SCPL", "R&M", "Management", "SCFL", "Traffic"];
// The full access catalogue: the five core departments plus the five
// optional rows. User-created departments are grouping-only and never
// appear here — only these ten codes ever hold a permission row.
const ACCESS_YARD_ROLE_DEPARTMENTS = ["SCPL", "R&M", "Management", "SCFL", "Traffic", "Bulletin", "Skips", "Booking", "Vehicles", "Drivers"];
// Seeded departments (DEPARTMENTS redesign, 7 Dec 2026), in tile order:
// the nine existing access departments 1:1 (codes exactly as the stored
// permission rows already use, so no row is rewritten) plus Drivers.
// Names and descriptions are plain-language display text; the code is the
// stable key and never changes once created.
const SEEDED_YARD_DEPARTMENTS = [
  { code: "SCPL", name: "Site Crew Picking Line (SCPL)", description: "The picking line crew. Connects to DOWNTIME.", module: "DOWNTIME", builtIn: true },
  { code: "Traffic", name: "Traffic", description: "Gatehouse and vehicle movements. Connects to GATELOG.", module: "GATELOG", builtIn: true },
  { code: "R&M", name: "Repair & Maintenance (R&M)", description: "Repairs and maintenance. Connects to Repair & Maintenance.", module: "R&M", builtIn: true },
  { code: "Management", name: "Management", description: "Staff and company management. Connects to Staff & Management.", module: "Staff & Management", builtIn: true },
  { code: "SCFL", name: "Site Crew Floor (SCFL)", description: "The floor crew. No connected module yet.", module: null, builtIn: true },
  { code: "Bulletin", name: "Bulletin Board (Bulletin)", description: "Notices, reminders and purchase requests. Connects to the Bulletin Board.", module: "Bulletin Board", builtIn: true },
  { code: "Skips", name: "Skip Management (Skips)", description: "Skip counts by size and type. Connects to SKIP MANAGEMENT.", module: "SKIP MANAGEMENT", builtIn: true },
  { code: "Booking", name: "Booking (Booking)", description: "Skip bookings and customers. Connects to BOOKING.", module: "BOOKING", builtIn: true },
  { code: "Vehicles", name: "Vehicle Management (Vehicles)", description: "Company vehicles, road status and mileage. Connects to VEHICLE MANAGEMENT.", module: "VEHICLE MANAGEMENT", builtIn: true },
  { code: "Drivers", name: "Drivers", description: "Staff who drive company vehicles. Connects to VEHICLE MANAGEMENT.", module: "VEHICLE MANAGEMENT", builtIn: false },
];
// Home department for each preset role name (migration + preset seeding).
// Driver lives under Drivers even though its only non-OFF row is Vehicles.
// Round 4 (7 Dec 2026): the stored "Driver" preset becomes
// "Machine Operator/Driver" — the old name is kept here only so a stored
// role that has not been renamed yet still finds its home.
const PRESET_ROLE_HOME_DEPARTMENTS = { "Manager": "Management", "Mechanic": "R&M", "Picking Line Crew": "SCPL", "Floor Crew": "SCFL", "Gateman": "Traffic", "Main Operator": "SCPL", "Driver": "Drivers", "Machine Operator/Driver": "Drivers", "Wagon/Lorry/RoRo Driver": "Drivers" };
// DEPARTMENTS round 4 (7 Dec 2026): Bulletin, Skips and Booking are
// universal menu areas, not organisational homes — they have no tile in the
// DEPARTMENTS list. A role homed to one of them renders under UNASSIGNED
// until the repair step below gives it a real home.
const NO_TILE_HOME_DEPARTMENT_CODES = ["Bulletin", "Skips", "Booking"];
// The stored "Driver" preset becomes "Machine Operator/Driver" (round 4:
// two driver types). The rename is in place — same role id, same matrix,
// same user assignments — so no stored identity breaks. It runs only when
// no role already carries the new name.
const RENAMED_DRIVER_ROLE = { from: "Driver", to: "Machine Operator/Driver" };
// DEPARTMENTS round 4 (7 Dec 2026): give a home department to every role
// that has none, or whose home is one of the three tile-less departments
// above. Preset homes win; otherwise the department where the role holds
// its highest level (ties go to the earliest tile in seed order, skipping
// the tile-less three). A role with no non-OFF row outside those three
// stays without a home (UNASSIGNED) until an admin moves it. No permission
// row is added, removed or rewritten. Returns { repaired, renamed }.
function repairYardRoleHomes(tables, timestamp) {
  const departments = rows(tables, "yard_departments");
  const byCode = new Map(departments.map(x => [String(x.code || "").toLowerCase(), x]));
  const byId = new Map(departments.map(x => [String(x.id), x]));
  const roles = rows(tables, "yard_roles");
  const permissionRows = rows(tables, "yard_role_department_permissions");
  const renamed = [];
  if (!roles.some(role => String(role.name || "").trim().toLowerCase() === RENAMED_DRIVER_ROLE.to.toLowerCase())) {
    for (const role of roles) {
      if (String(role.name || "").trim().toLowerCase() !== RENAMED_DRIVER_ROLE.from.toLowerCase()) continue;
      role.name = RENAMED_DRIVER_ROLE.to;
      role.version = Number(role.version || 0) + 1;
      role.updated_at = timestamp;
      renamed.push(role.id);
    }
  }
  let repaired = 0;
  for (const role of roles) {
    const home = role.home_department_id ? byId.get(String(role.home_department_id)) : null;
    if (home && !NO_TILE_HOME_DEPARTMENT_CODES.includes(String(home.code || ""))) continue;
    const presetHome = PRESET_ROLE_HOME_DEPARTMENTS[String(role.name || "").trim()];
    let next = presetHome ? byCode.get(presetHome.toLowerCase()) || null : null;
    if (!next) {
      const roleRows = permissionRows.filter(x => x.yard_role_id === role.id);
      let bestRank = 0, bestCode = null;
      for (const seed of SEEDED_YARD_DEPARTMENTS) {
        if (NO_TILE_HOME_DEPARTMENT_CODES.includes(seed.code)) continue;
        const row = roleRows.find(x => x.department === seed.code);
        const rank = row ? yardRoleLevelRank(row) : 0;
        if (rank > bestRank) { bestRank = rank; bestCode = seed.code; }
      }
      next = bestRank > 0 && bestCode ? byCode.get(bestCode.toLowerCase()) || null : null;
    }
    if (!next) continue;
    role.home_department_id = next.id;
    role.version = Number(role.version || 0) + 1;
    role.updated_at = timestamp;
    repaired += 1;
  }
  return { repaired, renamed };
}
// Display-only rank of a stored permission row, for choosing a role's home
// department during migration. Stored rows are hierarchical by validation,
// so the highest true flag is the level.
const yardRoleLevelRank = (row) => (row?.can_manage === true ? 4 : row?.can_edit === true ? 3 : row?.can_enter === true ? 2 : row?.can_view === true ? 1 : 0);
const hasAllCoreYardRoleDepartments = (departments) => CORE_YARD_ROLE_DEPARTMENTS.every(department => departments.includes(department));
const rows = (tables, name) => (tables[name] ||= []);
const dateLondon = (date) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London", year: "numeric", month: "2-digit", day: "2-digit" }).format(date);
const actorName = (value) => String(value || "SYSTEM").trim().slice(0, 80) || "SYSTEM";
const cleanText = (value, max = 120) => String(value ?? "").trim().slice(0, max);

function audit(tables, { visitId = null, actor = "SYSTEM", action, details = {} }, now) {
  rows(tables, "gatelog_audit").push({
    id: id(), visit_id: visitId, actor: actorName(actor), action,
    details, created_at: now().toISOString()
  });
}

function wasteIds(tables, visitId, labels, now) {
  const links = rows(tables, "gatelog_visit_waste_types");
  const waste = rows(tables, "gatelog_waste_types");
  const unique = [...new Set((Array.isArray(labels) ? labels : []).map(x => cleanText(x, 80)).filter(Boolean))];
  if (!unique.length) throw new Error("Select at least one waste type");
  if (unique.length > 12) throw new Error("A visit can contain up to 12 waste types");
  for (const label of unique) {
    let type = waste.find(x => String(x.label).toLowerCase() === label.toLowerCase());
    if (!type) {
      type = { id: id(), label, active: true, created_at: now().toISOString() };
      waste.push(type);
    } else {
      type.active = true;
      // Repair a legacy waste type stored without an id (created from
      // Settings before upserts generated one): without an id every link
      // is stored with waste_type_id undefined and every visit reads back
      // as the first waste type in the table. Give it an id in this same
      // transaction, before linking, so the new link carries a real id.
      if (type.id == null) type.id = id();
    }
    if (!links.some(x => x.visit_id === visitId && x.waste_type_id === type.id)) {
      // Store the label on the link itself: if the waste type is ever
      // permanently removed, departed visits keep their historical type
      // from this snapshot instead of losing it when the join finds
      // nothing. wasteLabels() falls back to it above.
      links.push({ visit_id: visitId, waste_type_id: type.id, label: type.label });
    }
  }
  return unique;
}

function wasteLabels(tables, visitId) {
  const links = rows(tables, "gatelog_visit_waste_types").filter(x => x.visit_id === visitId);
  const waste = rows(tables, "gatelog_waste_types");
  // Fall back to the label snapshotted on the link: a permanently removed
  // waste type no longer joins, but the departed visit keeps its historical
  // type. An orphan link (no id, no label) still resolves to nothing — it
  // cannot be attributed to any type.
  return links.map(link => waste.find(x => x.id === link.waste_type_id)?.label || link.label).filter(Boolean).sort();
}

function findOrCreateVehicle(tables, customerId, registration, now) {
  const list = rows(tables, "gatelog_vehicles");
  let vehicle = list.find(x => x.customer_id === customerId && String(x.registration).toUpperCase() === registration);
  if (vehicle) { vehicle.active = true; vehicle.updated_at = now().toISOString(); return vehicle; }
  vehicle = { id: id(), customer_id: customerId, registration, active: true, created_at: now().toISOString() };
  list.push(vehicle);
  return vehicle;
}

function createVisit(tables, customerId, registration, wasteTypes, actor, now) {
  const customer = rows(tables, "gatelog_customers").find(x => x.id === customerId && x.active !== false);
  if (!customer) throw new Error("Selected customer is unavailable");
  const reg = cleanText(registration, 20).toUpperCase();
  if (!reg) throw new Error("A valid vehicle registration is required");
  const vehicle = findOrCreateVehicle(tables, customerId, reg, now);
  const timestamp = now().toISOString();
  const visit = {
    id: id(), customer_id: customerId, vehicle_id: vehicle.id,
    vehicle_registration_snapshot: reg, visit_date: dateLondon(now()),
    time_in: timestamp, time_out: null, status: "ON_SITE",
    created_by: actorName(actor), departed_by: null, created_at: timestamp
  };
  rows(tables, "gatelog_visits").push(visit);
  wasteIds(tables, visit.id, wasteTypes, now);
  audit(tables, { visitId: visit.id, actor, action: "ARRIVAL", details: { registration: reg, wasteTypes } }, now);
  return visit;
}

function commonWaste(tables, visits) {
  const counts = new Map();
  for (const visit of visits) {
    for (const label of wasteLabels(tables, visit.id)) counts.set(label, (counts.get(label) || 0) + 1);
  }
  return [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0]?.[0] || "—";
}

function minutesBetween(start, end) {
  if (!start || !end) return null;
  const a = Date.parse(start), b = Date.parse(end);
  return Number.isFinite(a) && Number.isFinite(b) && b >= a ? (b - a) / 60000 : null;
}

function dateAdd(value, days) {
  const date = new Date(String(value) + "T12:00:00Z");
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function periodStats(tables, today) {
  const current = new Date(String(today) + "T12:00:00Z");
  const mondayOffset = (current.getUTCDay() + 6) % 7;
  const weekStart = dateAdd(today, -mondayOffset);
  const monthStart = today.slice(0, 7) + "-01";
  const monthEndDate = new Date(Date.UTC(current.getUTCFullYear(), current.getUTCMonth() + 1, 1));
  const monthEnd = monthEndDate.toISOString().slice(0, 10);
  const visits = rows(tables, "gatelog_visits");
  const ranges = [
    ["daily", today, dateAdd(today, 1)],
    ["weekly", weekStart, dateAdd(weekStart, 7)],
    ["monthly", monthStart, monthEnd],
    ["all_time", null, null]
  ];
  return ranges.map(([period_key, start, end]) => {
    const subset = visits.filter(v => (!start || v.visit_date >= start) && (!end || v.visit_date < end));
    const completed = subset.filter(v => v.status === "DEPARTED" && v.time_out);
    const durations = completed.map(v => minutesBetween(v.time_in, v.time_out)).filter(x => x !== null);
    const average = durations.length ? Math.round(durations.reduce((a, b) => a + b, 0) / durations.length) : null;
    return {
      period_key, total_visits: subset.length,
      most_common_waste_type: commonWaste(tables, subset),
      average_minutes: average, completed_visits: completed.length
    };
  });
}

function saveCentralBank(tables, args, now, includeStaffEvents = false) {
  const bankRows = rows(tables, "downtime_central_bank");
  const bank = bankRows.find(x => Number(x.id) === 1);
  if (!bank) throw new Error("Central Bank row is missing");
  if (Number(bank.version) !== Number(args.p_expected_version)) return null;
  if (!args.p_payload || typeof args.p_payload !== "object" || Array.isArray(args.p_payload)) throw new Error("Central payload must be an object");
  const timestamp = now().toISOString();
  bank.payload = args.p_payload;
  bank.version = Number(bank.version || 0) + 1;
  bank.updated_at = timestamp;
  rows(tables, "downtime_central_audit").push({
    id: id(), username: actorName(args.p_username || args.p_actor_username),
    action: includeStaffEvents ? "save-settings" : cleanText(args.p_action, 80),
    details: args.p_audit_details || args.p_details || {}, created_at: timestamp
  });
  if (includeStaffEvents) {
    const events = Array.isArray(args.p_staff_audit_events) ? args.p_staff_audit_events : [];
    const allowed = new Set(["staff-created", "staff-archived", "staff-restored", "staff-updated", "staff-roles-updated"]);
    for (const event of events) {
      if (!event || typeof event !== "object" || !allowed.has(event.action)) throw new Error("Staff audit event action is invalid");
      rows(tables, "downtime_central_audit").push({
        id: id(), username: actorName(args.p_username), action: event.action,
        details: event.details && typeof event.details === "object" ? event.details : {}, created_at: timestamp
      });
    }
  }
  return { version: bank.version, updatedAt: timestamp };
}

function ensureDate(value) {
  const date = String(value || "");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error("A valid ISO date is required");
  return date;
}

export const GITHUB_YARDHUB_RPC_HANDLERS = Object.freeze({
  async downtime_get_bootstrap_code({ tables, now }) {
    const bootstrap = rows(tables, "downtime_roots_bootstrap").find(row => row.singleton === true);
    const bank = rows(tables, "downtime_central_bank").find(row => Number(row.id) === 1);
    const code = globalThis.__YARDHUB_BOOTSTRAP_CODE__;
    if (!code || !bootstrap?.bootstrap_code_hash || !bootstrap?.bootstrap_code_expires_at ||
        !bank || (Array.isArray(bank.payload?.users) && bank.payload.users.length > 0) ||
        Date.parse(bootstrap.bootstrap_code_expires_at) <= now().getTime()) return null;
    const digest = await globalThis.crypto.subtle.digest("SHA-256", new TextEncoder().encode(code));
    const hash = Array.from(new Uint8Array(digest), value => value.toString(16).padStart(2, "0")).join("");
    return hash === bootstrap.bootstrap_code_hash ? code : null;
  },

  downtime_central_commit_identity_event({ tables, args, now }) {
    const result = saveCentralBank(tables, {
      p_expected_version: args.p_expected_version,
      p_payload: args.p_payload,
      p_actor_username: args.p_actor_username,
      p_action: args.p_action,
      p_details: args.p_details
    }, now, false);
    if (!result) throw Object.assign(new Error("VERSION_CONFLICT"), { status: 409 });
    return result;
  },

  // Permanent removal of one USER: the Central Bank payload (already built and checked by the
  // central-bank service), the USER's sessions, canonical role assignment and legacy hub tier
  // change in one compare-and-swap commit, so a retry either repeats nothing or everything.
  downtime_user_staff_remove({ tables, args, now }) {
    const userId = cleanText(args.p_user_id, 120), username = cleanText(args.p_username, 80);
    const actorUserId = cleanText(args.p_actor_user_id, 120);
    const actorUsername = cleanText(args.p_actor_username, 80);
    const actorDisplayName = cleanText(args.p_actor_display_name, 120);
    if (!userId || !username || !actorUserId || !actorUsername) throw new Error("Invalid USER removal request");
    const bootstrap = rows(tables, "downtime_roots_bootstrap").find(x => x.singleton === true);
    if (!bootstrap || bootstrap.user_id !== actorUserId) throw new Error("Only the immutable DEV may permanently remove a USER");
    if (bootstrap.user_id === userId) throw new Error("The DEV root account cannot be removed");
    if (rows(tables, "downtime_roots_assignments").some(x => x.user_id === userId && x.status === "ACTIVE")) {
      throw new Error("Revoke this account's ROOTS authority before removing it");
    }
    const payload = args.p_payload;
    if (!payload || !Array.isArray(payload.users) || payload.users.some(x => String(x?.userId || "").toLowerCase() === userId.toLowerCase())) {
      throw new Error("USER removal payload is invalid");
    }
    const result = saveCentralBank(tables, {
      p_expected_version: args.p_expected_version, p_payload: payload,
      p_actor_username: actorUsername, p_action: "USER_PERMANENTLY_REMOVED", p_details: args.p_details
    }, now, false);
    if (!result) throw Object.assign(new Error("VERSION_CONFLICT"), { status: 409 });
    let revokedRoleAssignments = 0;
    for (const assignment of rows(tables, "yard_role_assignments")) {
      if (assignment.user_id !== userId || assignment.status !== "ACTIVE") continue;
      assignment.status = "REVOKED";
      assignment.version = Number(assignment.version || 0) + 1;
      assignment.updated_at = now().toISOString();
      revokedRoleAssignments++;
      rows(tables, "yard_role_assignment_audit").push({
        id: id(), assignment_id: assignment.id, user_id: assignment.user_id,
        staff_id: assignment.staff_id, yard_role_id: assignment.yard_role_id,
        actor_user_id: actorUserId, actor_username: actorUsername, actor_display_name: actorDisplayName || actorUsername,
        action: "USER_REMOVED_REVOKED_ASSIGNMENT", details: { username }, created_at: now().toISOString()
      });
    }
    const sessions = rows(tables, "downtime_central_sessions");
    const kept = sessions.filter(x => String(x.username).toLowerCase() !== username.toLowerCase());
    const revokedSessions = sessions.length - kept.length;
    tables.downtime_central_sessions = kept;
    const tier = rows(tables, "yard_hub_tier_config").find(x => Number(x.id) === 1);
    const userTiers = tier?.payload?.userTiers;
    if (userTiers && typeof userTiers === "object") {
      const key = Object.keys(userTiers).find(name => name.toLowerCase() === username.toLowerCase());
      if (key) {
        const previous = structuredClone(tier.payload);
        delete tier.payload.userTiers[key];
        tier.version = Number(tier.version || 0) + 1;
        tier.updated_by = actorName(actorUsername);
        tier.updated_at = now().toISOString();
        rows(tables, "yard_hub_access_audit").push({
          id: id(), actor: actorName(actorUsername), action: "user-removed-clear-user-tier",
          previous_payload: previous, new_payload: tier.payload, created_at: tier.updated_at
        });
      }
    }
    return { ...result, revokedSessions, revokedRoleAssignments };
  },

  downtime_commit_central_bank({ tables, args, now }) {
    return saveCentralBank(tables, args, now, true);
  },

  yard_hub_save_tier_settings({ tables, args, now }) {
    const config = rows(tables, "yard_hub_tier_config");
    const current = config.find(x => Number(x.id) === 1);
    if (!current || Number(current.version) !== Number(args.p_expected_version)) return null;
    const previous = structuredClone(current.payload || {});
    current.payload = args.p_next_payload;
    current.version = Number(current.version || 0) + 1;
    current.updated_by = actorName(args.p_actor);
    current.updated_at = now().toISOString();
    rows(tables, "yard_hub_access_audit").push({
      id: id(), actor: actorName(args.p_actor), action: "tier-permissions-save",
      previous_payload: previous, new_payload: args.p_next_payload, created_at: current.updated_at
    });
    return current.version;
  },

  gatelog_create_arrival({ tables, args, now }) {
    const visit = createVisit(tables, args.p_customer_id, args.p_registration, args.p_waste_types, args.p_actor, now);
    return visit.id;
  },

  gatelog_create_customer_arrival({ tables, args, now }) {
    const name = cleanText(args.p_customer_name, 120);
    if (!name) throw new Error("A valid customer/company name is required");
    const customers = rows(tables, "gatelog_customers");
    let customer = customers.find(x => x.active !== false && String(x.customer_name).toLowerCase() === name.toLowerCase());
    const created = !customer;
    if (!customer) {
      customer = { id: id(), customer_name: name, active: true, created_at: now().toISOString() };
      customers.push(customer);
    }
    const visit = createVisit(tables, customer.id, args.p_registration, args.p_waste_types, args.p_actor, now);
    return [{ customer_id: customer.id, customer_name: customer.customer_name, visit_id: visit.id, customer_created: created }];
  },

  gatelog_register_departure({ tables, args, now }) {
    const visit = rows(tables, "gatelog_visits").find(x => x.id === args.p_visit_id && x.status === "ON_SITE");
    if (!visit) return [];
    const timestamp = now().toISOString();
    visit.status = "DEPARTED";
    visit.time_out = timestamp;
    visit.departed_by = actorName(args.p_actor);
    audit(tables, { visitId: visit.id, actor: args.p_actor, action: "DEPARTURE" }, now);
    return [{ id: visit.id, time_out: timestamp, status: visit.status }];
  },

  gatelog_assign_gateman({ tables, args, now }) {
    const dutyDate = ensureDate(args.p_duty_date);
    const list = rows(tables, "gatelog_daily_gateman_assignments");
    let assignment = list.find(x => x.duty_date === dutyDate);
    if (assignment?.is_locked) return [];
    const timestamp = now().toISOString();
    if (!assignment) {
      assignment = { duty_date: dutyDate, assigned_at: timestamp, is_locked: false, locked_by: null, locked_at: null };
      list.push(assignment);
    }
    Object.assign(assignment, {
      gateman_username: cleanText(args.p_gateman_username, 80),
      gateman_name: cleanText(args.p_gateman_name, 80),
      assigned_by: actorName(args.p_actor), assigned_at: timestamp,
      updated_by: actorName(args.p_actor), updated_at: timestamp
    });
    return [assignment];
  },

  gatelog_lock_gateman({ tables, args, now }) {
    const assignment = rows(tables, "gatelog_daily_gateman_assignments").find(x => x.duty_date === ensureDate(args.p_duty_date));
    if (!assignment || assignment.is_locked || !assignment.gateman_username) return [];
    const timestamp = now().toISOString();
    Object.assign(assignment, {
      is_locked: true, locked_by: actorName(args.p_actor), locked_at: timestamp,
      updated_by: actorName(args.p_actor), updated_at: timestamp
    });
    return [assignment];
  },

  gatelog_customer_visit_stats({ tables, now }) {
    const visits = rows(tables, "gatelog_visits");
    const today = dateLondon(now());
    const grouped = new Map();
    for (const visit of visits) {
      const current = grouped.get(visit.customer_id) || { customer_id: visit.customer_id, total_visits: 0, today_visits: 0 };
      current.total_visits += 1;
      if (visit.visit_date === today) current.today_visits += 1;
      grouped.set(visit.customer_id, current);
    }
    return [...grouped.values()];
  },

  gatelog_overall_statistics({ tables }) {
    const visits = rows(tables, "gatelog_visits");
    const completed = visits.filter(x => x.status === "DEPARTED" && x.time_out);
    const durations = completed.map(x => minutesBetween(x.time_in, x.time_out)).filter(x => x !== null);
    return [{
      total_visits: visits.length,
      most_common_waste_type: commonWaste(tables, visits),
      average_minutes: durations.length ? Math.round(durations.reduce((a, b) => a + b, 0) / durations.length) : null,
      completed_visits: completed.length
    }];
  },

  gatelog_period_statistics({ tables, args }) {
    return periodStats(tables, ensureDate(args.p_today));
  },

  gatelog_update_visit({ tables, args, now }) {
    const visit = rows(tables, "gatelog_visits").find(x => x.id === args.p_visit_id);
    if (!visit) throw new Error("Visit not found or already removed");
    const customer = rows(tables, "gatelog_customers").find(x => x.id === args.p_customer_id);
    if (!customer) throw new Error("Selected customer was not found");
    const registration = cleanText(args.p_registration, 20).toUpperCase();
    const visitDate = ensureDate(args.p_visit_date);
    const timeIn = new Date(args.p_time_in), timeOut = args.p_time_out ? new Date(args.p_time_out) : null;
    if (!registration || !Number.isFinite(timeIn.getTime())) throw new Error("Visit date and Time In are required");
    if (dateLondon(timeIn) !== visitDate) throw new Error("Visit date must match the UK date of Time In");
    if (timeOut && (!Number.isFinite(timeOut.getTime()) || timeOut < timeIn)) throw new Error("Time Out cannot be earlier than Time In");
    const before = {
      customer_id: visit.customer_id, registration: visit.vehicle_registration_snapshot,
      visit_date: visit.visit_date, time_in: visit.time_in, time_out: visit.time_out,
      status: visit.status, waste_types: wasteLabels(tables, visit.id)
    };
    const vehicle = findOrCreateVehicle(tables, customer.id, registration, now);
    Object.assign(visit, {
      customer_id: customer.id, vehicle_id: vehicle.id,
      vehicle_registration_snapshot: registration, visit_date: visitDate,
      time_in: timeIn.toISOString(), time_out: timeOut?.toISOString() || null,
      status: timeOut ? "DEPARTED" : "ON_SITE",
      departed_by: timeOut ? actorName(args.p_actor) : null
    });
    rows(tables, "gatelog_visit_waste_types").splice(0, rows(tables, "gatelog_visit_waste_types").length,
      ...rows(tables, "gatelog_visit_waste_types").filter(x => x.visit_id !== visit.id));
    const labels = wasteIds(tables, visit.id, args.p_waste_types, now);
    const after = {
      customer_id: customer.id, customer_name: customer.customer_name,
      registration, visit_date: visitDate, time_in: visit.time_in, time_out: visit.time_out,
      status: visit.status, waste_types: labels
    };
    audit(tables, { visitId: visit.id, actor: args.p_actor, action: "VISIT_UPDATED", details: { before, after } }, now);
    return visit.id;
  },

  gatelog_delete_visit({ tables, args, now }) {
    const visits = rows(tables, "gatelog_visits");
    const index = visits.findIndex(x => x.id === args.p_visit_id);
    if (index < 0) return null;
    const visit = visits[index];
    const customer = rows(tables, "gatelog_customers").find(x => x.id === visit.customer_id);
    const details = {
      visit_id: visit.id, customer_id: visit.customer_id,
      customer_name: customer?.customer_name || "Unknown",
      registration: visit.vehicle_registration_snapshot,
      visit_date: visit.visit_date, time_in: visit.time_in, time_out: visit.time_out,
      status: visit.status, created_by: visit.created_by, departed_by: visit.departed_by,
      waste_types: wasteLabels(tables, visit.id)
    };
    audit(tables, { visitId: visit.id, actor: args.p_actor, action: "VISIT_DELETED", details }, now);
    visits.splice(index, 1);
    rows(tables, "gatelog_visit_waste_types").splice(0, rows(tables, "gatelog_visit_waste_types").length,
      ...rows(tables, "gatelog_visit_waste_types").filter(x => x.visit_id !== visit.id));
    return visit.id;
  },

  downtime_roots_manage_identity: function({ tables, args, now }) {
    const userId = cleanText(args.p_user_id, 120), staffId = cleanText(args.p_staff_id, 120);
    const action = cleanText(args.p_action, 20).toUpperCase();
    const rootsClass = cleanText(args.p_roots_class, 20).toUpperCase();
    const actorUserId = cleanText(args.p_actor_user_id, 120);
    const actorUsername = cleanText(args.p_actor_username, 80);
    const actorDisplayName = cleanText(args.p_actor_display_name, 120);
    if (!userId || !staffId || userId === staffId || !["ASSIGN", "RECLASSIFY", "REVOKE"].includes(action) || !actorUserId || !actorUsername || !actorDisplayName) {
      throw new Error("Invalid protected ROOTS lifecycle request");
    }
    if (["ASSIGN", "RECLASSIFY"].includes(action) && !["DEV1", "ADMIN"].includes(rootsClass)) {
      throw new Error("A protected DEV1 or ADMIN classification is required");
    }
    const assignments = rows(tables, "downtime_roots_assignments");
    let assignment = assignments.find(x => x.user_id === userId || x.staff_id === staffId);
    let previousClass = null, nextClass = rootsClass, auditAction;
    const timestamp = now().toISOString();
    if (!assignment) {
      if (action !== "ASSIGN") throw new Error("Protected ROOTS assignment does not exist");
      assignment = {
        id: id(), user_id: userId, staff_id: staffId, roots_class: rootsClass,
        status: "ACTIVE", version: 1, assigned_by_user_id: actorUserId,
        assigned_by_username: actorUsername, assigned_by_display_name: actorDisplayName,
        assigned_at: timestamp, updated_at: timestamp, revoked_at: null
      };
      assignments.push(assignment);
      auditAction = rootsClass === "DEV1" ? "ROOTS_DEV1_ASSIGNED" : "ROOTS_ADMIN_ASSIGNED";
    } else {
      if (assignment.user_id !== userId || assignment.staff_id !== staffId) throw new Error("USER and STAFF IDs are already linked to a different protected ROOTS identity");
      previousClass = assignment.roots_class;
      if (action === "ASSIGN") {
        if (assignment.status === "ACTIVE" && assignment.roots_class === rootsClass) {
          return { user_id: userId, staff_id: staffId, roots_class: assignment.roots_class, status: assignment.status, version: assignment.version, replayed: true };
        }
        if (assignment.status === "ACTIVE") throw new Error("An active ROOTS classification already exists; use an authorised reclassification");
        if (Number(args.p_expected_version) !== Number(assignment.version)) throw Object.assign(new Error("ROOTS_ASSIGNMENT_VERSION_CONFLICT"), { status: 409 });
        Object.assign(assignment, { roots_class: rootsClass, status: "ACTIVE", version: assignment.version + 1, revoked_at: null });
        auditAction = rootsClass === "DEV1" ? "ROOTS_DEV1_ASSIGNED" : "ROOTS_ADMIN_ASSIGNED";
        nextClass = rootsClass;
      } else if (action === "RECLASSIFY") {
        if (assignment.status !== "ACTIVE") throw new Error("Only an active ROOTS identity can be reclassified");
        if (Number(args.p_expected_version) !== Number(assignment.version)) throw Object.assign(new Error("ROOTS_ASSIGNMENT_VERSION_CONFLICT"), { status: 409 });
        if (assignment.roots_class === rootsClass) {
          return { user_id: userId, staff_id: staffId, roots_class: assignment.roots_class, status: assignment.status, version: assignment.version, replayed: true };
        }
        Object.assign(assignment, { roots_class: rootsClass, version: assignment.version + 1 });
        auditAction = "ROOTS_RECLASSIFIED";
        nextClass = rootsClass;
      } else {
        if (assignment.status === "REVOKED") {
          return { user_id: userId, staff_id: staffId, roots_class: assignment.roots_class, status: assignment.status, version: assignment.version, replayed: true };
        }
        if (Number(args.p_expected_version) !== Number(assignment.version)) throw Object.assign(new Error("ROOTS_ASSIGNMENT_VERSION_CONFLICT"), { status: 409 });
        Object.assign(assignment, { status: "REVOKED", version: assignment.version + 1, revoked_at: timestamp });
        auditAction = "ROOTS_REVOKED";
        nextClass = assignment.roots_class;
      }
      Object.assign(assignment, {
        assigned_by_user_id: actorUserId, assigned_by_username: actorUsername,
        assigned_by_display_name: actorDisplayName, updated_at: timestamp
      });
    }
    rows(tables, "downtime_roots_assignment_audit").push({
      id: id(), assignment_id: assignment.id, user_id: userId, staff_id: staffId,
      roots_class: nextClass, actor_user_id: actorUserId, actor_username: actorUsername,
      actor_display_name: actorDisplayName, action: auditAction, created_at: timestamp
    });
    return {
      user_id: assignment.user_id, staff_id: assignment.staff_id,
      roots_class: assignment.roots_class, status: assignment.status,
      version: assignment.version, replayed: false, previous_roots_class: previousClass
    };
  },

  // Seed the ten departments on first load (DEPARTMENTS redesign, 7 Dec
  // 2026). Idempotent: a code that already exists is skipped, and a role
  // that already has a home department keeps it. Existing roles get a home
  // department from their matrix: the preset home for the seven preset
  // names, otherwise the department where the role holds its highest
  // level (ties go to the earliest tile in seed order). A role with no
  // non-OFF row stays without a home department (UNASSIGNED) until an
  // admin moves it. No permission row is added, removed or rewritten.
  yard_department_ensure_seed: function({ tables, args, now }) {
    const actorUserId = cleanText(args.p_actor_user_id, 120);
    const actorUsername = cleanText(args.p_actor_username, 80);
    const actorDisplayName = cleanText(args.p_actor_display_name, 120);
    if (!actorUserId || !actorUsername || !actorDisplayName) throw new Error("Invalid department seed request");
    const departments = rows(tables, "yard_departments");
    const timestamp = now().toISOString();
    const created = [];
    SEEDED_YARD_DEPARTMENTS.forEach((seed, index) => {
      if (departments.some(x => String(x.code || "").toLowerCase() === seed.code.toLowerCase())) return;
      const department = { id: id(), code: seed.code, name: seed.name, description: seed.description, module: seed.module, builtIn: seed.builtIn, sortOrder: index + 1, status: "ACTIVE", version: 1, created_by_user_id: actorUserId, created_by: actorUsername, created_at: timestamp, updated_at: timestamp };
      departments.push(department);
      rows(tables, "yard_department_audit").push({
        id: id(), yard_department_id: department.id, actor_user_id: actorUserId, actor_username: actorUsername, actor_display_name: actorDisplayName,
        action: "YARD_DEPARTMENT_SEEDED", previous_definition: null,
        next_definition: { ...department }, created_at: timestamp
      });
      created.push(seed.code);
    });
    // Round 4: homes are assigned by the shared repair step, which also
    // renames a stored "Driver" role to "Machine Operator/Driver" in
    // place and never homes a role to Bulletin, Skips or Booking (no tile).
    const { repaired: homesAssigned, renamed } = repairYardRoleHomes(tables, timestamp);
    return { created, homesAssigned, renamed };
  },

  // DEPARTMENTS round 4 (7 Dec 2026): ROOTS-only, idempotent repair step.
  // Gives a home department to any role with none, re-homes roles whose
  // home is Bulletin, Skips or Booking (tile-less since round 4), and
  // renames a stored "Driver" role to "Machine Operator/Driver" in place.
  // Safe to run any time: roles that already have a proper home are
  // untouched, and no permission row is added, removed or rewritten.
  yard_department_repair_homes: function({ tables, args, now }) {
    const actorUserId = cleanText(args.p_actor_user_id, 120);
    const actorUsername = cleanText(args.p_actor_username, 80);
    const actorDisplayName = cleanText(args.p_actor_display_name, 120);
    if (!actorUserId || !actorUsername || !actorDisplayName) throw new Error("Invalid department repair request");
    const timestamp = now().toISOString();
    const { repaired, renamed } = repairYardRoleHomes(tables, timestamp);
    rows(tables, "yard_department_audit").push({
      id: id(), yard_department_id: null, actor_user_id: actorUserId, actor_username: actorUsername, actor_display_name: actorDisplayName,
      action: "YARD_DEPARTMENT_HOMES_REPAIRED", previous_definition: null,
      next_definition: { repaired, renamed }, created_at: timestamp
    });
    return { repaired, renamed };
  },

  // Create or edit a department (DEPARTMENTS redesign, 7 Dec 2026).
  // ROOTS-only at the API layer. The code is set once on create and never
  // changes afterwards, so stored permission rows and role homes keep
  // resolving; the name may be renamed, including for built-in
  // departments. A new department is grouping-only: it never adds a
  // matrix row.
  yard_department_save: function({ tables, args, now }) {
    const isNew = !args.p_department_id;
    const departmentId = isNew ? id() : cleanText(args.p_department_id, 120);
    const name = cleanText(args.p_name, 80);
    const description = cleanText(args.p_description, 500);
    const code = cleanText(args.p_code, 80);
    const status = cleanText(args.p_status, 20).toUpperCase() || "ACTIVE";
    const actorUserId = cleanText(args.p_actor_user_id, 120);
    const actorUsername = cleanText(args.p_actor_username, 80);
    const actorDisplayName = cleanText(args.p_actor_display_name, 120);
    if (!departmentId || !name || !actorUserId || !actorUsername || !actorDisplayName || !["ACTIVE", "RETIRED"].includes(status)) throw new Error("Invalid department request");
    if (isNew && !code) throw new Error("A department code is required.");
    const departments = rows(tables, "yard_departments");
    if (departments.some(x => String(x.name || "").trim().toLowerCase() === name.toLowerCase() && x.id !== departmentId)) throw new Error("A department named " + name + " already exists. Choose a different name.");
    if (isNew && departments.some(x => String(x.code || "").toLowerCase() === code.toLowerCase())) throw new Error("A department with code " + code + " already exists. Choose a different name.");
    let department = departments.find(x => x.id === departmentId);
    let previous = null, action;
    const timestamp = now().toISOString();
    if (department) {
      if (Number(department.version) !== Number(args.p_expected_version)) throw Object.assign(new Error("YARD_DEPARTMENT_VERSION_CONFLICT"), { status: 409 });
      previous = { ...department };
      action = "YARD_DEPARTMENT_UPDATED";
      Object.assign(department, { name, description, status, version: department.version + 1, updated_at: timestamp });
    } else {
      if (Number(args.p_expected_version) !== 0) throw Object.assign(new Error("YARD_DEPARTMENT_VERSION_CONFLICT"), { status: 409 });
      const maxOrder = departments.reduce((max, x) => Math.max(max, Number(x.sortOrder || 0)), 0);
      department = { id: departmentId, code, name, description, module: null, builtIn: false, sortOrder: maxOrder + 1, status, version: 1, created_by_user_id: actorUserId, created_by: actorUsername, created_at: timestamp, updated_at: timestamp };
      departments.push(department);
      action = "YARD_DEPARTMENT_CREATED";
    }
    rows(tables, "yard_department_audit").push({
      id: id(), yard_department_id: department.id, actor_user_id: actorUserId, actor_username: actorUsername, actor_display_name: actorDisplayName,
      action, previous_definition: previous, next_definition: { ...department }, created_at: timestamp
    });
    return { ...department };
  },

  // Remove a department (DEPARTMENTS redesign, 7 Dec 2026). Blocked while
  // any Worksite Role lives in the department, or any user is assigned to
  // one of those roles — the refusal names the blocking roles and how many
  // users each one has. Built-in departments cannot be removed. A removed
  // department's permission rows are NOT deleted from other roles (only
  // the ten access departments hold rows); the resolver ignores rows for
  // unknown departments. Removal is permanent: the record is deleted and
  // the removal is written to the audit table.
  yard_department_remove: function({ tables, args, now }) {
    const departmentId = cleanText(args.p_department_id, 120);
    const actorUserId = cleanText(args.p_actor_user_id, 120);
    const actorUsername = cleanText(args.p_actor_username, 80);
    const actorDisplayName = cleanText(args.p_actor_display_name, 120);
    if (!departmentId || !actorUserId || !actorUsername || !actorDisplayName) throw new Error("Invalid department removal request");
    const departments = rows(tables, "yard_departments");
    const index = departments.findIndex(x => x.id === departmentId);
    if (index < 0) throw new Error("Department not found. Refresh and try again.");
    const department = departments[index];
    if (department.builtIn === true) throw new Error("Built-in department " + department.name + " cannot be removed.");
    const roles = rows(tables, "yard_roles").filter(x => String(x.home_department_id || "") === departmentId);
    if (roles.length) {
      const assignments = rows(tables, "yard_role_assignments");
      const blockers = roles.map(role => {
        const users = assignments.filter(x => x.yard_role_id === role.id && x.status === "ACTIVE").length;
        return role.name + " (" + users + " user" + (users === 1 ? "" : "s") + " assigned)";
      });
      throw new Error("Move or remove these Worksite Roles before removing " + department.name + ": " + blockers.join("; ") + ".");
    }
    departments.splice(index, 1);
    rows(tables, "yard_department_audit").push({
      id: id(), yard_department_id: departmentId, actor_user_id: actorUserId, actor_username: actorUsername, actor_display_name: actorDisplayName,
      action: "YARD_DEPARTMENT_REMOVED", previous_definition: { ...department }, next_definition: null, created_at: now().toISOString()
    });
    return { ok: true, removed: { id: department.id, code: department.code, name: department.name } };
  },

  // Create any missing preset Worksite Roles (by name, case-insensitive) in one commit.
  // Existing roles with the same name are never changed.
  yard_role_ensure_presets: function({ tables, args, now }) {
    const actorUserId = cleanText(args.p_actor_user_id, 120);
    const actorUsername = cleanText(args.p_actor_username, 80);
    const actorDisplayName = cleanText(args.p_actor_display_name, 120);
    const presets = Array.isArray(args.p_presets) ? args.p_presets : null;
    const departments = ACCESS_YARD_ROLE_DEPARTMENTS;
    if (!actorUserId || !actorUsername || !actorDisplayName || !presets || presets.length > 20) throw new Error("Invalid Worksite Role preset request");
    const roles = rows(tables, "yard_roles");
    const permissionRows = rows(tables, "yard_role_department_permissions");
    const created = [];
    for (const preset of presets) {
      const name = cleanText(preset?.name, 80), description = cleanText(preset?.description, 500);
      const permissions = Array.isArray(preset?.permissions) ? preset.permissions : [];
      const presetDepartments = permissions.map(p => p?.department);
      if (!name || permissions.length < 5 || permissions.length > 10 || new Set(presetDepartments).size !== presetDepartments.length ||
          presetDepartments.some(department => !departments.includes(department)) || !hasAllCoreYardRoleDepartments(presetDepartments) ||
          permissions.some(p => ["can_view", "can_enter", "can_edit", "can_manage"].some(key => typeof p[key] !== "boolean"))) {
        throw new Error("Worksite Role presets must define all five approved departments");
      }
      if (roles.some(role => String(role.name || "").trim().toLowerCase() === name.toLowerCase())) continue;
      const roleId = id(), timestamp = now().toISOString();
      const homeCode = preset?.homeDepartment ? String(preset.homeDepartment) : PRESET_ROLE_HOME_DEPARTMENTS[name];
      const homeDepartment = homeCode ? rows(tables, "yard_departments").find(x => String(x.code || "").toLowerCase() === homeCode.toLowerCase()) : null;
      // Round 4: a preset may arrive as DRAFT — the Wagon/Lorry/RoRo
      // Driver preset is display only until DAILY exists, so it is created
      // DRAFT and can never be assigned (assign requires ACTIVE).
      const presetStatus = preset?.status === "DRAFT" ? "DRAFT" : "ACTIVE";
      const role = { id: roleId, name, description, status: presetStatus, version: 1, home_department_id: homeDepartment ? homeDepartment.id : null, created_by_user_id: actorUserId, created_by: actorUsername, created_at: timestamp, updated_at: timestamp };
      roles.push(role);
      const nextPermissions = permissions.map(p => ({ yard_role_id: roleId, department: p.department, can_view: p.can_view, can_enter: p.can_enter, can_edit: p.can_edit, can_manage: p.can_manage }));
      permissionRows.push(...nextPermissions);
      rows(tables, "yard_role_definition_audit").push({
        id: id(), yard_role_id: roleId, actor_user_id: actorUserId, actor_username: actorUsername, actor_display_name: actorDisplayName,
        action: "YARD_ROLE_PRESET_CREATED", previous_definition: null,
        next_definition: { id: roleId, name, description, status: presetStatus, version: 1, home_department_id: role.home_department_id, permissions: nextPermissions.map(({ yard_role_id, ...rest }) => rest) },
        created_at: timestamp
      });
      created.push({ id: roleId, name });
    }
    return { created };
  },

  yard_role_save_definition: function({ tables, args, now }) {
    const roleId = cleanText(args.p_role_id, 120);
    const name = cleanText(args.p_name, 80);
    const description = cleanText(args.p_description, 500);
    const status = cleanText(args.p_status, 20).toUpperCase();
    const actorUserId = cleanText(args.p_actor_user_id, 120);
    const actorUsername = cleanText(args.p_actor_username, 80);
    const actorDisplayName = cleanText(args.p_actor_display_name, 120);
    const permissions = args.p_permissions;
    const departments = ACCESS_YARD_ROLE_DEPARTMENTS;
    // The role's home department (DEPARTMENTS redesign, 7 Dec 2026): the
    // department tile the role lives under. Null means UNASSIGNED. It must
    // name a department record that exists; the matrix itself still holds
    // exactly one row per access department and is unchanged by the move.
    const homeDepartmentId = args.p_home_department_id == null || args.p_home_department_id === "" ? null : cleanText(args.p_home_department_id, 120);
    if (homeDepartmentId && !rows(tables, "yard_departments").some(x => x.id === homeDepartmentId)) throw new Error("Home department not found. Refresh and try again.");
    if (!roleId || !name || !["DRAFT", "ACTIVE", "RETIRED"].includes(status) || !actorUserId || !actorUsername || !actorDisplayName || !Array.isArray(permissions) || permissions.length < 5 || permissions.length > 10) {
      throw new Error("Invalid WORKSITE ROLE definition request");
    }
    const seen = new Set();
    for (const permission of permissions) {
      if (!permission || !departments.includes(permission.department) || seen.has(permission.department) ||
          ["can_view", "can_enter", "can_edit", "can_manage"].some(key => typeof permission[key] !== "boolean")) {
        throw new Error("WORKSITE ROLE permissions must contain exactly one explicit record for each approved department");
      }
      seen.add(permission.department);
    }
    if (!hasAllCoreYardRoleDepartments([...seen])) throw new Error("WORKSITE ROLE must define all five approved departments");
    const roles = rows(tables, "yard_roles");
    let role = roles.find(x => x.id === roleId);
    let previous = null, action;
    if (role) {
      if (Number(role.version) !== Number(args.p_expected_version)) throw Object.assign(new Error("YARD_ROLE_VERSION_CONFLICT"), { status: 409 });
      if (status === "RETIRED" && rows(tables, "yard_role_assignments").some(x => x.yard_role_id === roleId && x.status === "ACTIVE")) {
        throw new Error("Reassign every USER before retiring this WORKSITE ROLE");
      }
      const existingPermissions = rows(tables, "yard_role_department_permissions").filter(x => x.yard_role_id === roleId);
      previous = {
        id: role.id, name: role.name, description: role.description, status: role.status,
        version: role.version, home_department_id: role.home_department_id || null,
        permissions: existingPermissions.map(x => ({ department: x.department, can_view: x.can_view, can_enter: x.can_enter, can_edit: x.can_edit, can_manage: x.can_manage }))
      };
      action = role.status !== "ACTIVE" && status === "ACTIVE" ? "YARD_ROLE_ACTIVATED" :
        role.status === "ACTIVE" && status === "RETIRED" ? "YARD_ROLE_RETIRED" : "YARD_ROLE_UPDATED";
      Object.assign(role, { name, description, status, home_department_id: homeDepartmentId, version: role.version + 1, updated_at: now().toISOString() });
    } else {
      if (Number(args.p_expected_version) !== 0) throw Object.assign(new Error("YARD_ROLE_VERSION_CONFLICT"), { status: 409 });
      role = {
        id: roleId, name, description, status, version: 1, home_department_id: homeDepartmentId,
        created_by_user_id: actorUserId, created_by: actorUsername,
        created_at: now().toISOString(), updated_at: now().toISOString()
      };
      roles.push(role);
      action = status === "ACTIVE" ? "YARD_ROLE_ACTIVATED" : "YARD_ROLE_CREATED";
    }
    const permissionRows = rows(tables, "yard_role_department_permissions");
    const retained = permissionRows.filter(x => x.yard_role_id !== roleId);
    const nextPermissions = permissions.map(p => ({
      yard_role_id: roleId, department: p.department,
      can_view: p.can_view, can_enter: p.can_enter, can_edit: p.can_edit, can_manage: p.can_manage
    }));
    permissionRows.splice(0, permissionRows.length, ...retained, ...nextPermissions);
    const next = {
      id: role.id, name: role.name, description: role.description, status: role.status,
      version: role.version, home_department_id: role.home_department_id || null,
      permissions: nextPermissions.map(x => ({ department: x.department, can_view: x.can_view, can_enter: x.can_enter, can_edit: x.can_edit, can_manage: x.can_manage }))
    };
    rows(tables, "yard_role_definition_audit").push({
      id: id(), yard_role_id: roleId, actor_user_id: actorUserId,
      actor_username: actorUsername, actor_display_name: actorDisplayName,
      action, previous_definition: previous, next_definition: next, created_at: now().toISOString()
    });
    return next;
  },

  yard_role_assign_user: function({ tables, args, now }) {
    const userId = cleanText(args.p_user_id, 120), staffId = cleanText(args.p_staff_id, 120);
    const roleId = cleanText(args.p_yard_role_id, 120);
    const actorUserId = cleanText(args.p_actor_user_id, 120);
    const actorUsername = cleanText(args.p_actor_username, 80);
    const actorDisplayName = cleanText(args.p_actor_display_name, 120);
    const role = rows(tables, "yard_roles").find(x => x.id === roleId && x.status === "ACTIVE");
    if (!userId || !staffId || !roleId || userId === staffId || !actorUserId || !actorUsername || !actorDisplayName) throw new Error("Invalid USER/STAFF/WORKSITE ROLE assignment request");
    if (!role) throw new Error("Canonical WORKSITE ROLE is missing or inactive");
    const permissionDepartments = rows(tables, "yard_role_department_permissions").filter(x => x.yard_role_id === roleId).map(x => x.department);
    if (permissionDepartments.length < 5 || permissionDepartments.length > 10 || !hasAllCoreYardRoleDepartments(permissionDepartments)) throw new Error("Canonical WORKSITE ROLE requires the five approved department permission records (Bulletin, Skips, Booking, Vehicles and Drivers optional)");
    const assignments = rows(tables, "yard_role_assignments");
    let assignment = assignments.find(x => x.user_id === userId);
    let inserted = false;
    if (!assignment) {
      assignment = {
        id: id(), user_id: userId, staff_id: staffId, yard_role_id: roleId,
        status: "ACTIVE", version: 1, verified_at: now().toISOString(),
        assigned_by_user_id: actorUserId, assigned_by: actorUsername,
        created_at: now().toISOString(), updated_at: now().toISOString()
      };
      assignments.push(assignment);
      inserted = true;
      rows(tables, "yard_role_assignment_audit").push({
        id: id(), assignment_id: assignment.id, user_id: userId, staff_id: staffId,
        yard_role_id: roleId, actor_user_id: actorUserId, actor_username: actorUsername,
        actor_display_name: actorDisplayName, action: "USER_YARD_ROLE_ASSIGNED",
        details: { version: assignment.version, role_name: role.name }, created_at: now().toISOString()
      });
    } else if (assignment.staff_id !== staffId || assignment.yard_role_id !== roleId || assignment.status !== "ACTIVE") {
      throw new Error("USER already has a different or inactive WORKSITE ROLE assignment");
    }
    return {
      user_id: assignment.user_id, staff_id: assignment.staff_id,
      yard_role_id: assignment.yard_role_id, status: assignment.status,
      version: assignment.version, verified_at: assignment.verified_at, replayed: !inserted
    };
  },

  yard_role_reassign_user: function({ tables, args, now }) {
    const userId = cleanText(args.p_user_id, 120), staffId = cleanText(args.p_staff_id, 120);
    const roleId = cleanText(args.p_yard_role_id, 120);
    const actorUserId = cleanText(args.p_actor_user_id, 120);
    const actorUsername = cleanText(args.p_actor_username, 80);
    const actorDisplayName = cleanText(args.p_actor_display_name, 120);
    if (!userId || !staffId || !roleId || userId === staffId || !actorUserId || !actorUsername || !actorDisplayName) {
      throw new Error("Invalid USER/STAFF/WORKSITE ROLE reassignment request");
    }
    const role = rows(tables, "yard_roles").find(x => x.id === roleId && x.status === "ACTIVE");
    if (!role) throw new Error("Canonical WORKSITE ROLE is missing or inactive");
    const reassignPermissionDepartments = rows(tables, "yard_role_department_permissions").filter(x => x.yard_role_id === roleId).map(x => x.department);
    if (reassignPermissionDepartments.length < 5 || reassignPermissionDepartments.length > 10 || !hasAllCoreYardRoleDepartments(reassignPermissionDepartments)) {
      throw new Error("Canonical WORKSITE ROLE requires the five approved department permission records (Bulletin, Skips, Booking, Vehicles and Drivers optional)");
    }
    const assignment = rows(tables, "yard_role_assignments").find(x => x.user_id === userId);
    if (!assignment) throw new Error("USER has no existing WORKSITE ROLE assignment");
    if (assignment.staff_id !== staffId) throw new Error("USER/STAFF assignment does not match immutable linked identity");
    if (Number(assignment.version) !== Number(args.p_expected_version)) throw Object.assign(new Error("YARD_ROLE_ASSIGNMENT_VERSION_CONFLICT"), { status: 409 });
    if (assignment.status === "ACTIVE" && assignment.yard_role_id === roleId) {
      return { user_id: userId, staff_id: staffId, yard_role_id: roleId, status: assignment.status, version: assignment.version, verified_at: assignment.verified_at, replayed: true };
    }
    const previousRoleId = assignment.yard_role_id;
    const action = assignment.status === "REVOKED" ? "USER_YARD_ROLE_RESTORED" : "USER_YARD_ROLE_REASSIGNED";
    Object.assign(assignment, {
      yard_role_id: roleId, status: "ACTIVE", version: assignment.version + 1,
      verified_at: now().toISOString(), assigned_by_user_id: actorUserId,
      assigned_by: actorUsername, updated_at: now().toISOString()
    });
    rows(tables, "yard_role_assignment_audit").push({
      id: id(), assignment_id: assignment.id, user_id: userId, staff_id: staffId,
      yard_role_id: roleId, actor_user_id: actorUserId, actor_username: actorUsername,
      actor_display_name: actorDisplayName, action,
      details: { previous_yard_role_id: previousRoleId, version: assignment.version },
      created_at: now().toISOString()
    });
    return { user_id: userId, staff_id: staffId, yard_role_id: roleId, status: assignment.status, version: assignment.version, verified_at: assignment.verified_at, replayed: false };
  },

  downtime_identity_reset_preserve_dev: function({ tables, args, now }) {
    const actorUserId = cleanText(args.p_actor_user_id, 120);
    const actorUsername = cleanText(args.p_actor_username, 80).toUpperCase();
    const actorDisplayName = cleanText(args.p_actor_display_name, 120);
    const sessionHash = cleanText(args.p_actor_session_hash, 200);
    if (!actorUserId || !actorUsername || !actorDisplayName || !sessionHash) {
      throw new Error("Identity reset requires the authenticated DEV actor and active session");
    }
    const bootstrap = rows(tables, "downtime_roots_bootstrap").find(x => x.singleton === true);
    if (!bootstrap || bootstrap.user_id !== actorUserId) throw new Error("Identity reset actor is not the immutable current DEV bootstrap");
    const sessions = rows(tables, "downtime_central_sessions");
    if (!sessions.some(x => x.token_hash === sessionHash && String(x.username).trim().toUpperCase() === actorUsername && Date.parse(x.expires_at) > now().getTime())) {
      throw new Error("The authenticated DEV session is no longer active");
    }
    if (rows(tables, "downtime_identity_reset_runs").some(x => x.singleton === true)) {
      throw new Error("The one-time identity reset has already been completed");
    }
    const bank = rows(tables, "downtime_central_bank").find(x => Number(x.id) === 1);
    if (!bank || !bank.payload || typeof bank.payload !== "object") throw new Error("Central USER directory is unavailable");
    if (Number(bank.version) !== Number(args.p_expected_version)) throw Object.assign(new Error("IDENTITY_RESET_VERSION_CONFLICT"), { status: 409 });
    const users = Array.isArray(bank.payload.users) ? bank.payload.users : [];
    // The immutable root is bound by bootstrap USER ID; its name is "DEV" in single-company
    // installs or the company's chosen first OWNER name in multi-company mode.
    const devUser = users.find(account => String(account.userId).toLowerCase() === actorUserId.toLowerCase() && String(account.username).trim().toUpperCase() === actorUsername && (actorUsername === "DEV" || account.tier === "OWNER") && account.enabled !== false);
    if (!devUser) throw new Error("The existing DEV USER record is missing or disabled");

    const previousUserCount = users.length;
    const previousStaffCount = Object.keys(bank.payload.staff?.profiles || {}).length;
    const previousRosterCount = Array.isArray(bank.payload.staff?.roster) ? bank.payload.staff.roster.length : 0;
    const nextPayload = structuredClone(bank.payload);
    nextPayload.users = [structuredClone(devUser)];
    nextPayload.staff = { ...(nextPayload.staff && typeof nextPayload.staff === "object" ? nextPayload.staff : {}), roster: [], profiles: {} };
    nextPayload.appData = {
      ...(nextPayload.appData && typeof nextPayload.appData === "object" ? nextPayload.appData : {}),
      staffRoster: [], operatorProfiles: {}
    };

    for (const assignment of rows(tables, "yard_role_assignments")) {
      if (assignment.status !== "ACTIVE") continue;
      assignment.status = "REVOKED";
      assignment.version = Number(assignment.version || 0) + 1;
      assignment.updated_at = now().toISOString();
      rows(tables, "yard_role_assignment_audit").push({
        id: id(), assignment_id: assignment.id, user_id: assignment.user_id,
        staff_id: assignment.staff_id, yard_role_id: assignment.yard_role_id,
        actor_user_id: actorUserId, actor_username: "DEV", actor_display_name: actorDisplayName,
        action: "IDENTITY_RESET_REVOKED_ASSIGNMENT",
        details: { reason: "USER and STAFF directory reset; WORKSITE ROLE definitions retained" },
        created_at: now().toISOString()
      });
    }
    for (const assignment of rows(tables, "downtime_roots_assignments")) {
      if (assignment.status !== "ACTIVE") continue;
      assignment.status = "REVOKED";
      assignment.version = Number(assignment.version || 0) + 1;
      assignment.revoked_at = now().toISOString();
      assignment.updated_at = now().toISOString();
      rows(tables, "downtime_roots_assignment_audit").push({
        id: id(), assignment_id: assignment.id, user_id: assignment.user_id,
        staff_id: assignment.staff_id, roots_class: assignment.roots_class,
        actor_user_id: actorUserId, actor_username: "DEV", actor_display_name: actorDisplayName,
        action: "ROOTS_REVOKED", created_at: now().toISOString()
      });
    }

    const tier = rows(tables, "yard_hub_tier_config").find(x => Number(x.id) === 1);
    if (tier) {
      const previous = structuredClone(tier.payload || {});
      const next = { ...previous, userTiers: {} };
      tier.payload = next;
      tier.version = Number(tier.version || 0) + 1;
      tier.updated_by = "DEV";
      tier.updated_at = now().toISOString();
      rows(tables, "yard_hub_access_audit").push({
        id: id(), actor: "DEV", action: "identity-reset-clear-user-tiers",
        previous_payload: previous, new_payload: next, created_at: now().toISOString()
      });
    }

    bank.payload = nextPayload;
    bank.version = Number(bank.version) + 1;
    bank.updated_at = now().toISOString();
    tables.downtime_central_sessions = sessions.filter(x => x.token_hash === sessionHash && String(x.username).trim().toUpperCase() === actorUsername);
    rows(tables, "downtime_identity_reset_runs").push({
      singleton: true, old_dev_user_id: actorUserId, new_dev_user_id: actorUserId,
      performed_at: now().toISOString()
    });
    rows(tables, "downtime_central_audit").push({
      id: id(), username: "DEV", action: "identity-reset-preserve-dev",
      details: {
        devUserIdPreserved: true, previousUserCount,
        removedUserCount: Math.max(previousUserCount - 1, 0),
        removedStaffProfileCount: previousStaffCount,
        removedStaffRosterCount: previousRosterCount,
        staffPhotoObjectsRemovedByService: true,
        ordinaryYardRoleDefinitionsPreserved: true,
        rootedRoleDefinitionsPreserved: true,
        operationalRecordsPreserved: true
      },
      created_at: now().toISOString()
    });
    return {
      ok: true, version: bank.version, devUserId: actorUserId,
      removedUserCount: Math.max(previousUserCount - 1, 0),
      removedStaffProfileCount: previousStaffCount,
      removedStaffRosterCount: previousRosterCount,
      devSessionPreserved: true
    };
  }

});

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const helperSource = readFileSync(join(root, "yardhub/runtime/pdf-download.js"), "utf8");

/* A browser-shaped sandbox for the shared helper. `navigator` and `document`
 * are replaced per test; everything else is the real Node global.
 *
 * Round 2: the helper is SYNCHRONOUS — yardhubDownloadPdf returns an
 * outcome string immediately and never awaits before the share/open/click.
 * The sandbox models that contract: `share` and `window.open` are given a
 * gesture flag, so a test can prove the share happened inside the tap. */
function makeSandbox({ canShare = false, shareBehaviour = "ok", ios = false, openBehaviour = "ok" } = {}) {
  const anchors = [];
  const createdUrls = [];
  const revokedUrls = [];
  const timers = [];
  const sharedFiles = [];
  const openedUrls = [];
  const errors = [];
  const gesture = { active: true };
  const sandbox = {
    console,
    Blob,
    File,
    atob,
    fetch,
    setTimeout: (fn, ms) => { timers.push({ fn, ms }); return timers.length; },
    clearTimeout: () => {},
    URL: {
      createObjectURL(blob) { const url = "blob:test/" + createdUrls.length; createdUrls.push({ url, blob }); return url; },
      revokeObjectURL(url) { revokedUrls.push(url); }
    },
    navigator: {
      userAgent: ios ? "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15" : "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
      platform: ios ? "iPhone" : "Win32",
      maxTouchPoints: ios ? 5 : 0,
      canShare: canShare ? () => true : undefined,
      share: async ({ files }) => {
        if (!gesture.active) { const error = new Error("Not allowed"); error.name = "NotAllowedError"; throw error; }
        sharedFiles.push(...files);
        if (shareBehaviour === "abort") { const error = new Error("Share cancelled"); error.name = "AbortError"; throw error; }
        if (shareBehaviour === "denied") { const error = new Error("Not allowed"); error.name = "NotAllowedError"; throw error; }
      }
    },
    open(url, target) {
      if (!gesture.active) return null;
      openedUrls.push({ url, target });
      return openBehaviour === "null" ? null : { closed: false };
    },
    document: {
      body: { appendChild() {}, },
      createElement(tag) {
        if (tag === "script") {
          const el = { async: true, onload: null, onerror: null, remove() {} };
          return el;
        }
        if (tag !== "a") throw new Error("unexpected element: " + tag);
        const anchor = { clickCount: 0, remove() {}, click() { this.clickCount += 1; if (this.throwOnClick) throw new Error("click blocked"); } };
        anchors.push(anchor);
        return anchor;
      },
      head: { appendChild() {} }
    }
  };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(helperSource, sandbox, { filename: "pdf-download.js" });
  const onError = (message) => { errors.push(message); };
  return { sandbox, anchors, createdUrls, revokedUrls, timers, sharedFiles, openedUrls, errors, gesture, onError };
}

/* Flush the microtask queue so share() promise handlers have run. */
const flush = () => new Promise((resolve) => setImmediate(resolve));

/* Values built inside the vm sandbox carry the sandbox realm's prototypes,
 * so strict deep-equality needs a plain JSON round-trip first. */
const plain = (value) => JSON.parse(JSON.stringify(value));

const pdfBytes = new Uint8Array([37, 80, 68, 70, 45, 49, 46, 55, 10, 37, 37, 69, 79, 70]);
const pdfBlob = () => new Blob([pdfBytes], { type: "application/pdf" });

test("the download entry point is synchronous — no await before the share", () => {
  const { sandbox } = makeSandbox({ canShare: true });
  assert.equal(sandbox.yardhubDownloadPdf.constructor.name, "Function");
  assert.equal(sandbox.yardhubDataUrlToPdfBlob.constructor.name, "Function");
});

test("iOS path: navigator.share is called synchronously inside the tap, with the stored file name", () => {
  const { sandbox, sharedFiles, anchors, errors, onError } = makeSandbox({ canShare: true, ios: true });
  const outcome = sandbox.yardhubDownloadPdf(pdfBlob(), "RM_KIVERCO_20261207T083000Z.pdf", onError);
  assert.equal(outcome, "shared");
  assert.equal(sharedFiles.length, 1);
  assert.equal(sharedFiles[0].name, "RM_KIVERCO_20261207T083000Z.pdf");
  assert.equal(sharedFiles[0].type, "application/pdf");
  assert.equal(anchors.length, 0);
  assert.deepEqual(errors, []);
  return sharedFiles[0].arrayBuffer().then((buffer) => {
    assert.deepEqual([...new Uint8Array(buffer)], [...pdfBytes]);
  });
});

test("a share that fails because the gesture expired reports the retry message, never a silent 'downloaded'", async () => {
  const { sandbox, anchors, errors, gesture, onError } = makeSandbox({ canShare: true, ios: true });
  gesture.active = false;
  /* share() returns a rejected promise rather than throwing, so the call
   * itself is issued ('shared') and the failure is reported through the
   * rejection handler below — with no anchor fallback and no false
   * 'downloaded'. */
  const outcome = sandbox.yardhubDownloadPdf(pdfBlob(), "RM_X.pdf", onError);
  assert.equal(outcome, "shared");
  assert.equal(anchors.length, 0);
  await flush();
  assert.deepEqual(errors, ["The PDF could not be shared. Tap DOWNLOAD again to save it."]);
});

test("dismissing the share sheet cancels quietly — no anchor download follows", async () => {
  const { sandbox, anchors, errors, onError } = makeSandbox({ canShare: true, ios: true, shareBehaviour: "abort" });
  const outcome = sandbox.yardhubDownloadPdf(pdfBlob(), "RM_X.pdf", onError);
  assert.equal(outcome, "shared");
  assert.equal(anchors.length, 0);
  await flush();
  assert.deepEqual(errors, []);
});

test("a denied share shows the plain retry message and never falls back to a silent anchor", async () => {
  const { sandbox, anchors, errors, onError } = makeSandbox({ canShare: true, ios: true, shareBehaviour: "denied" });
  const outcome = sandbox.yardhubDownloadPdf(pdfBlob(), "RM_X.pdf", onError);
  assert.equal(outcome, "shared");
  assert.equal(anchors.length, 0);
  await flush();
  assert.deepEqual(errors, ["The PDF could not be shared. Tap DOWNLOAD again to save it."]);
});

test("iOS without a share sheet: window.open opens the viewer synchronously in the tap", () => {
  const { sandbox, anchors, createdUrls, openedUrls, errors, onError } = makeSandbox({ canShare: false, ios: true });
  const outcome = sandbox.yardhubDownloadPdf(pdfBlob(), "RM_X.pdf", onError);
  assert.equal(outcome, "opened");
  assert.equal(openedUrls.length, 1);
  assert.equal(openedUrls[0].target, "_blank");
  assert.equal(openedUrls[0].url, createdUrls[0].url);
  assert.equal(anchors.length, 0);
  assert.deepEqual(errors, []);
});

test("iOS window.open returning null is a visible failure, never a false 'downloaded'", () => {
  const { sandbox, anchors, errors, onError } = makeSandbox({ canShare: false, ios: true, openBehaviour: "null" });
  const outcome = sandbox.yardhubDownloadPdf(pdfBlob(), "RM_X.pdf", onError);
  assert.equal(outcome, "failed");
  assert.equal(anchors.length, 0);
  assert.deepEqual(errors, ["The PDF could not be downloaded. Check your connection and try again."]);
});

test("desktop path: anchor download keeps the file name and revokes after 10 s", () => {
  const { sandbox, anchors, createdUrls, revokedUrls, timers, errors, onError } = makeSandbox({ canShare: false });
  const outcome = sandbox.yardhubDownloadPdf(pdfBlob(), "Downtime_2026-12-07_Daily.pdf", onError);
  assert.equal(outcome, "downloaded");
  assert.equal(anchors.length, 1);
  assert.equal(anchors[0].download, "Downtime_2026-12-07_Daily.pdf");
  assert.equal(anchors[0].clickCount, 1);
  assert.equal(anchors[0].href, createdUrls[0].url);
  assert.deepEqual(errors, []);
  assert.equal(timers.length, 1);
  assert.equal(timers[0].ms, 10000);
  assert.deepEqual(revokedUrls, []);
  timers[0].fn();
  assert.deepEqual(revokedUrls, [createdUrls[0].url]);
  return createdUrls[0].blob.arrayBuffer().then((buffer) => {
    assert.deepEqual([...new Uint8Array(buffer)], [...pdfBytes]);
  });
});

test("a failed download reports one plain message through onError and returns 'failed'", () => {
  const failing = makeSandbox({ canShare: false });
  failing.sandbox.document.createElement = () => ({ remove() {}, click() { throw new Error("click blocked"); } });
  const outcome = failing.sandbox.yardhubDownloadPdf(pdfBlob(), "RM_X.pdf", failing.onError);
  assert.equal(outcome, "failed");
  assert.deepEqual(failing.errors, ["The PDF could not be downloaded. Check your connection and try again."]);
  assert.equal(failing.sandbox.yardhubDownloadPdfFailureMessage, "The PDF could not be downloaded. Check your connection and try again.");
});

test("a non-Blob input reports the plain failure message and returns 'failed'", () => {
  const { sandbox, errors, onError } = makeSandbox({ canShare: true });
  const outcome = sandbox.yardhubDownloadPdf("not a blob", "RM_X.pdf", onError);
  assert.equal(outcome, "failed");
  assert.deepEqual(errors, ["The PDF could not be downloaded. Check your connection and try again."]);
});

test("R&M path: a data: URL decodes synchronously to the stored bytes, with no fetch", () => {
  const { sandbox, sharedFiles, onError } = makeSandbox({ canShare: true, ios: true });
  const base64 = Buffer.from(pdfBytes).toString("base64");
  const blob = sandbox.yardhubDataUrlToPdfBlob("data:application/pdf;base64," + base64);
  assert.ok(blob instanceof Blob);
  assert.equal(blob.type, "application/pdf");
  const outcome = sandbox.yardhubDownloadPdf(blob, "RM_KIVERCO_20261207T083000Z.pdf", onError);
  assert.equal(outcome, "shared");
  assert.equal(sharedFiles[0].name, "RM_KIVERCO_20261207T083000Z.pdf");
  return sharedFiles[0].arrayBuffer().then((buffer) => {
    assert.deepEqual([...new Uint8Array(buffer)], [...pdfBytes]);
  });
});

test("R&M path: a malformed data: URL throws the plain failure message", () => {
  const { sandbox } = makeSandbox();
  assert.throws(
    () => sandbox.yardhubDataUrlToPdfBlob("https://example.invalid/report.pdf"),
    (error) => error.message === "The PDF could not be downloaded. Check your connection and try again."
  );
  assert.throws(
    () => sandbox.yardhubDataUrlToPdfBlob("data:application/pdf;base64,!!!not-base64!!!"),
    (error) => error.message === "The PDF could not be downloaded. Check your connection and try again."
  );
});

test("GATELOG file name comes from the report period and dates", () => {
  const { sandbox } = makeSandbox();
  assert.equal(
    sandbox.yardhubGatelogReportFileName({ period: "daily", from: "2026-12-07", to: "2026-12-07" }),
    "GATELOG_DAILY_2026-12-07_to_2026-12-07.pdf"
  );
  assert.equal(
    sandbox.yardhubGatelogReportFileName({ period: "weekly", from: "2026-12-07", to: "2026-12-12" }),
    "GATELOG_WEEKLY_2026-12-07_to_2026-12-12.pdf"
  );
  assert.equal(
    sandbox.yardhubGatelogReportFileName({ period: "monthly", from: "2026-12-01", to: "2026-12-31" }),
    "GATELOG_MONTHLY_2026-12-01_to_2026-12-31.pdf"
  );
});

/* Fixture in the exact shape the gatelog-api "report" action returns. */
const gatelogReport = {
  period: "daily",
  from: "2026-12-07",
  to: "2026-12-07",
  visits: [
    { visit_date: "2026-12-07", time_in: "2026-12-07T08:15:00.000Z", time_out: "2026-12-07T10:30:00.000Z", customer_name: "Acme Waste Ltd", vehicle_registration_snapshot: "AB12 CDE", waste_types: ["General waste", "Wood"], status: "DEPARTED" },
    { visit_date: "2026-12-07", time_in: "2026-12-07T11:00:00.000Z", time_out: null, customer_name: "Beta Skips", vehicle_registration_snapshot: "XY99 ZZZ", waste_types: ["Metal"], status: "ON_SITE" }
  ],
  assignments: [
    { duty_date: "2026-12-07", gateman_name: "Jan", is_locked: true },
    { duty_date: "2026-12-06", gateman_name: "Sam", is_locked: false }
  ]
};

/* What the fresh HTML report (writeReport, gatelog-day-management.js) shows,
 * recomputed here from that source so the PDF mapping is checked against the
 * HTML, not against itself. */
function expectedFreshRows(report) {
  return {
    title: "DAILY GATELOG VISIT REPORT",
    assignmentRows: report.assignments.map((a) => [
      new Date(a.duty_date + "T12:00:00").toLocaleDateString("en-GB", { weekday: "long", day: "2-digit", month: "short", year: "numeric" }),
      a.gateman_name + " \u00b7 " + (a.is_locked ? "LOCKED" : "NOT LOCKED")
    ]),
    visitHead: ["DATE", "TIME IN", "CUSTOMER / COMPANY", "REG", "WASTE TYPE(S)", "TIME OUT / STATUS"],
    visitRows: report.visits.map((v) => [
      new Date(v.visit_date + "T12:00:00").toLocaleDateString("en-GB"),
      v.time_in ? new Date(v.time_in).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" }) : "\u2014",
      v.customer_name,
      v.vehicle_registration_snapshot,
      v.waste_types.join(", "),
      v.time_out ? new Date(v.time_out).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" }) : "ON SITE"
    ])
  };
}

test("GATELOG PDF rows (fresh view) match the HTML report row for row", () => {
  const { sandbox } = makeSandbox();
  const rows = sandbox.yardhubGatelogReportRows(gatelogReport, "fresh");
  const expected = expectedFreshRows(gatelogReport);
  assert.equal(rows.title, expected.title);
  assert.deepEqual(plain(rows.assignmentHead), ["DATE", "GATEMAN"]);
  assert.deepEqual(plain(rows.assignmentRows), expected.assignmentRows);
  assert.deepEqual(plain(rows.visitHead), expected.visitHead);
  assert.deepEqual(plain(rows.visitRows), expected.visitRows);
  assert.equal(rows.visitRows.length, 2);
  assert.match(rows.periodText, /^Period: 2026-12-07 to 2026-12-07 \u00b7 Generated: /);
});

/* What the archived HTML report (printReport, gatelog-settings.js) shows:
 * raw dates/times and a Status column, no assignments table. */
test("GATELOG PDF rows (archive view) match the archived HTML report", () => {
  const { sandbox } = makeSandbox();
  const rows = sandbox.yardhubGatelogReportRows(gatelogReport, "archive");
  assert.equal(rows.title, "GATELOG \u00b7 DAILY REPORT");
  assert.equal(rows.periodText, "2026-12-07 \u2014 2026-12-07 \u00b7 2 visits");
  assert.equal(rows.assignmentHead, null);
  assert.deepEqual(plain(rows.assignmentRows), []);
  assert.deepEqual(plain(rows.visitHead), ["Date", "Customer", "Registration", "Waste", "Time In", "Time Out", "Status"]);
  assert.deepEqual(plain(rows.visitRows), [
    ["2026-12-07", "Acme Waste Ltd", "AB12 CDE", "General waste, Wood", "2026-12-07T08:15:00.000Z", "2026-12-07T10:30:00.000Z", "DEPARTED"],
    ["2026-12-07", "Beta Skips", "XY99 ZZZ", "Metal", "2026-12-07T11:00:00.000Z", "\u2014", "ON_SITE"]
  ]);
});

test("GATELOG PDF build passes the same rows to jsPDF and returns PDF bytes", async () => {
  const { sandbox } = makeSandbox();
  const tables = [];
  const texts = [];
  class FakePDF {
    constructor() { this.lastAutoTable = { finalY: 100 }; }
    setProperties() {}
    setFillColor() {}
    rect() {}
    setTextColor() {}
    setFont() {}
    setFontSize() {}
    text(value) { texts.push(String(value)); }
    setDrawColor() {}
    setLineWidth() {}
    line() {}
    autoTable(options) { tables.push(options); }
    getNumberOfPages() { return 1; }
    setPage() {}
    output() { return new Blob([pdfBytes], { type: "application/pdf" }); }
  }
  FakePDF.API = { autoTable: true };
  sandbox.jspdf = { jsPDF: FakePDF };
  const blob = await sandbox.yardhubBuildGatelogVisitReportPdf(gatelogReport, "fresh");
  assert.ok(blob instanceof Blob);
  assert.equal(blob.type, "application/pdf");
  assert.deepEqual([...new Uint8Array(await blob.arrayBuffer())], [...pdfBytes]);
  assert.equal(tables.length, 2);
  assert.deepEqual(plain(tables[0].head), [["DATE", "GATEMAN"]]);
  assert.deepEqual(plain(tables[0].body), plain(sandbox.yardhubGatelogReportRows(gatelogReport, "fresh").assignmentRows));
  assert.deepEqual(plain(tables[1].body), plain(sandbox.yardhubGatelogReportRows(gatelogReport, "fresh").visitRows));
  assert.ok(texts.some((t) => t === "DAILY GATELOG VISIT REPORT"));
  assert.ok(texts.some((t) => t.startsWith("VISIT REGISTER \u00b7 2 VISITS") || t === "VISIT REGISTER \u00b7 2 VISITS"));
});

test("GATELOG sync download: a cached Blob shares synchronously inside the tap", () => {
  const { sandbox, sharedFiles, errors, onError } = makeSandbox({ canShare: true, ios: true });
  const cache = { blob: pdfBlob() };
  const outcome = sandbox.yardhubDownloadGatelogVisitReportPdfSync(gatelogReport, "fresh", cache, onError);
  assert.equal(outcome, "shared");
  assert.equal(sharedFiles.length, 1);
  assert.equal(sharedFiles[0].name, "GATELOG_DAILY_2026-12-07_to_2026-12-07.pdf");
  assert.deepEqual(errors, []);
});

test("GATELOG sync download: with the library loaded, the PDF builds synchronously and shares", () => {
  const { sandbox, sharedFiles, errors, onError } = makeSandbox({ canShare: true, ios: true });
  class FakePDF {
    constructor() { this.lastAutoTable = { finalY: 100 }; }
    setProperties() {}
    setFillColor() {}
    rect() {}
    setTextColor() {}
    setFont() {}
    setFontSize() {}
    text() {}
    setDrawColor() {}
    setLineWidth() {}
    line() {}
    autoTable() {}
    getNumberOfPages() { return 1; }
    setPage() {}
    output() { return new Blob([pdfBytes], { type: "application/pdf" }); }
  }
  FakePDF.API = { autoTable: true };
  sandbox.jspdf = { jsPDF: FakePDF };
  const cache = { blob: null };
  const outcome = sandbox.yardhubDownloadGatelogVisitReportPdfSync(gatelogReport, "fresh", cache, onError);
  assert.equal(outcome, "shared");
  assert.equal(sharedFiles.length, 1);
  assert.equal(sharedFiles[0].name, "GATELOG_DAILY_2026-12-07_to_2026-12-07.pdf");
  assert.ok(cache.blob instanceof Blob);
  assert.deepEqual(errors, []);
});

test("GATELOG sync download: with the library still loading, it says so and prepares in the background", async () => {
  const { sandbox, sharedFiles, errors, onError } = makeSandbox({ canShare: true, ios: true });
  class FakePDF {
    constructor() { this.lastAutoTable = { finalY: 100 }; }
    setProperties() {}
    setFillColor() {}
    rect() {}
    setTextColor() {}
    setFont() {}
    setFontSize() {}
    text() {}
    setDrawColor() {}
    setLineWidth() {}
    line() {}
    autoTable() {}
    getNumberOfPages() { return 1; }
    setPage() {}
    output() { return new Blob([pdfBytes], { type: "application/pdf" }); }
  }
  FakePDF.API = { autoTable: true };
  /* The helper's own script loader: deliver the fake library on append. */
  sandbox.document.createElement = (tag) => {
    if (tag === "script") return { async: true, onload: null, onerror: null, remove() {} };
    throw new Error("unexpected element: " + tag);
  };
  sandbox.document.head.appendChild = (el) => {
    if (String(el.src || "").includes("jspdf.umd.min.js")) sandbox.jspdf = { jsPDF: FakePDF };
    if (typeof el.onload === "function") el.onload();
  };
  const cache = { blob: null };
  const outcome = sandbox.yardhubDownloadGatelogVisitReportPdfSync(gatelogReport, "archive", cache, onError);
  assert.equal(outcome, "preparing");
  assert.equal(sharedFiles.length, 0);
  assert.deepEqual(errors, ["The PDF is still being prepared. Tap DOWNLOAD again in a moment."]);
  await flush();
  await flush();
  assert.ok(cache.blob instanceof Blob);
  const second = sandbox.yardhubDownloadGatelogVisitReportPdfSync(gatelogReport, "archive", cache, onError);
  assert.equal(second, "shared");
  assert.equal(sharedFiles.length, 1);
  assert.equal(sharedFiles[0].name, "GATELOG_DAILY_2026-12-07_to_2026-12-07.pdf");
});

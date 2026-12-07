import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const helperSource = readFileSync(join(root, "yardhub/runtime/pdf-download.js"), "utf8");

/* A browser-shaped sandbox for the shared helper. `navigator` and `document`
 * are replaced per test; everything else is the real Node global. */
function makeSandbox({ canShare = false, shareBehaviour = "ok" } = {}) {
  const anchors = [];
  const createdUrls = [];
  const revokedUrls = [];
  const timers = [];
  const sharedFiles = [];
  const sandbox = {
    console,
    Blob,
    File,
    fetch,
    setTimeout: (fn, ms) => { timers.push({ fn, ms }); return timers.length; },
    URL: {
      createObjectURL(blob) { const url = "blob:test/" + createdUrls.length; createdUrls.push({ url, blob }); return url; },
      revokeObjectURL(url) { revokedUrls.push(url); }
    },
    navigator: {
      canShare: canShare ? () => true : undefined,
      share: async ({ files }) => {
        sharedFiles.push(...files);
        if (shareBehaviour === "abort") { const error = new Error("Share cancelled"); error.name = "AbortError"; throw error; }
        if (shareBehaviour === "denied") { const error = new Error("Not allowed"); error.name = "NotAllowedError"; throw error; }
      }
    },
    document: {
      body: { appendChild() {}, },
      createElement(tag) {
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
  return { sandbox, anchors, createdUrls, revokedUrls, timers, sharedFiles };
}

/* Values built inside the vm sandbox carry the sandbox realm's prototypes,
 * so strict deep-equality needs a plain JSON round-trip first. */
const plain = (value) => JSON.parse(JSON.stringify(value));

const pdfBytes = new Uint8Array([37, 80, 68, 70, 45, 49, 46, 55, 10, 37, 37, 69, 79, 70]);
const pdfBlob = () => new Blob([pdfBytes], { type: "application/pdf" });

test("iOS path: navigator.share is tried first, with the stored file name", async () => {
  const { sandbox, sharedFiles, anchors } = makeSandbox({ canShare: true });
  const outcome = await sandbox.yardhubDownloadPdf(pdfBlob(), "RM_KIVERCO_20261207T083000Z.pdf");
  assert.equal(outcome, "shared");
  assert.equal(sharedFiles.length, 1);
  assert.equal(sharedFiles[0].name, "RM_KIVERCO_20261207T083000Z.pdf");
  assert.equal(sharedFiles[0].type, "application/pdf");
  assert.deepEqual([...new Uint8Array(await sharedFiles[0].arrayBuffer())], [...pdfBytes]);
  assert.equal(anchors.length, 0);
});

test("desktop path: anchor download keeps the file name and revokes after 10 s", async () => {
  const { sandbox, anchors, createdUrls, revokedUrls, timers } = makeSandbox({ canShare: false });
  const outcome = await sandbox.yardhubDownloadPdf(pdfBlob(), "Downtime_2026-12-07_Daily.pdf");
  assert.equal(outcome, "downloaded");
  assert.equal(anchors.length, 1);
  assert.equal(anchors[0].download, "Downtime_2026-12-07_Daily.pdf");
  assert.equal(anchors[0].clickCount, 1);
  assert.equal(anchors[0].href, createdUrls[0].url);
  assert.deepEqual([...new Uint8Array(await createdUrls[0].blob.arrayBuffer())], [...pdfBytes]);
  assert.equal(timers.length, 1);
  assert.equal(timers[0].ms, 10000);
  assert.deepEqual(revokedUrls, []);
  timers[0].fn();
  assert.deepEqual(revokedUrls, [createdUrls[0].url]);
});

test("dismissing the share sheet cancels quietly — no anchor download follows", async () => {
  const { sandbox, anchors } = makeSandbox({ canShare: true, shareBehaviour: "abort" });
  const outcome = await sandbox.yardhubDownloadPdf(pdfBlob(), "RM_X.pdf");
  assert.equal(outcome, "cancelled");
  assert.equal(anchors.length, 0);
});

test("a denied share falls back to the anchor download", async () => {
  const { sandbox, anchors } = makeSandbox({ canShare: true, shareBehaviour: "denied" });
  const outcome = await sandbox.yardhubDownloadPdf(pdfBlob(), "Downtime_2026-12-07_Weekly.pdf");
  assert.equal(outcome, "downloaded");
  assert.equal(anchors.length, 1);
  assert.equal(anchors[0].download, "Downtime_2026-12-07_Weekly.pdf");
});

test("a failed download throws one plain message, never silence", async () => {
  const failing = makeSandbox({ canShare: false });
  failing.sandbox.document.createElement = () => ({ remove() {}, click() { throw new Error("click blocked"); } });
  await assert.rejects(
    failing.sandbox.yardhubDownloadPdf(pdfBlob(), "RM_X.pdf"),
    (error) => error.message === "The PDF could not be downloaded. Check your connection and try again."
  );
  assert.equal(failing.sandbox.yardhubDownloadPdfFailureMessage, "The PDF could not be downloaded. Check your connection and try again.");
});

test("R&M path: a data: URL download returns the stored bytes with the stored file name", async () => {
  const { sandbox, sharedFiles } = makeSandbox({ canShare: true });
  const base64 = Buffer.from(pdfBytes).toString("base64");
  const outcome = await sandbox.yardhubDownloadPdfDataUrl("data:application/pdf;base64," + base64, "RM_KIVERCO_20261207T083000Z.pdf");
  assert.equal(outcome, "shared");
  assert.equal(sharedFiles[0].name, "RM_KIVERCO_20261207T083000Z.pdf");
  assert.deepEqual([...new Uint8Array(await sharedFiles[0].arrayBuffer())], [...pdfBytes]);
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

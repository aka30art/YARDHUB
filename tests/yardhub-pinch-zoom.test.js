// Pinch-zoom unlock (F-S30 / audit Q3, owner decision 13 Dec 2026, reversing
// the November 2026 lock): people must be able to pinch-zoom to read.
// The only zoom blocker was maximum-scale=1 in every page's viewport meta.
// mobile-no-zoom.css never blocked pinch zoom — it stops iOS Safari
// auto-zooming on tap (16px form text) and sideways drift — so it stays.
import test from "node:test";
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import path from "node:path";

const root = path.resolve(new URL("..", import.meta.url).pathname);
const read = rel => readFile(path.join(root, rel), "utf8");

test("every runtime page allows pinch zoom (no maximum-scale / user-scalable lock)", async () => {
  const pages = (await readdir(path.join(root, "yardhub/runtime")))
    .filter(f => f.endsWith(".html")).sort();
  assert.deepEqual(pages, [
    "central-bank-admin.html", "index.html", "plant-overview-preview.html",
    "platform-admin.html", "repair-maintenance.html",
  ], "the five pages users read, incl. sign-in and admin");
  for (const page of pages) {
    const html = await read("yardhub/runtime/" + page);
    const metas = [...html.matchAll(/<meta\s+name="viewport"\s+content="([^"]*)"/g)].map(m => m[1]);
    assert.equal(metas.length, 1, page + ": exactly one viewport meta");
    const parts = new Set(metas[0].split(",").map(s => s.trim().replace(/\s+/g, "")));
    assert.ok(parts.has("width=device-width"), page + ": width=device-width kept");
    assert.ok(parts.has("initial-scale=1"), page + ": initial-scale=1 kept (starts unzoomed)");
    for (const part of parts) {
      assert.ok(!part.startsWith("maximum-scale"), page + ": " + part + " would cap pinch zoom");
      assert.ok(part !== "user-scalable=no" && part !== "user-scalable=0",
        page + ": " + part + " would block pinch zoom");
    }
  }
});

test("no JS gesture handler blocks pinch zoom", async () => {
  const files = (await readdir(path.join(root, "yardhub/runtime")))
    .filter(f => /\.(js|html)$/.test(f));
  for (const file of files) {
    const src = await read("yardhub/runtime/" + file);
    assert.doesNotMatch(src, /gesturestart|gesturechange|gestureend/,
      file + ": Safari gesture handler could preventDefault pinch zoom");
  }
});

test("mobile-no-zoom.css keeps only its harmless rules (16px controls, no sideways drift)", async () => {
  const css = await read("yardhub/runtime/mobile-no-zoom.css");
  assert.match(css, /font-size:16px!important/, "iOS tap auto-zoom guard stays");
  assert.match(css, /overflow-x:clip/, "no sideways drift stays");
  assert.doesNotMatch(css, /touch-action\s*:\s*none/, "nothing disables touch gestures");
});

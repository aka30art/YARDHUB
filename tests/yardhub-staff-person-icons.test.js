import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";

const code = await readFile(new URL("../yardhub/runtime/assets/staff/staff-image-library.js", import.meta.url), "utf8");
const runtime = await readFile(new URL("../yardhub/runtime/index.html", import.meta.url), "utf8");

function loadLibrary(central) {
  const window = {};
  if (central) window.DowntimeCentral = central;
  vm.runInNewContext(code, { window });
  return window;
}

function imgStub(overrides = {}) {
  return { src: "", alt: "", onerror: null, isConnected: true, ...overrides };
}

const COLORS = {
  SCPL: "#FFC400",
  "R&M": "#69D9E8",
  Management: "#B5A5FF",
  SCFL: "#70BBFF",
  Traffic: "#8ED7AD",
};
const MUTED = "#9AAFBD";

function svgFromSrc(src) {
  assert.match(src, /^data:image\/svg\+xml;charset=utf-8,/);
  return decodeURIComponent(src.slice("data:image/svg+xml;charset=utf-8,".length));
}

test("department colours: known values, case and trim, empty and unknown are muted", () => {
  const { DowntimeStaffImages: lib } = loadLibrary();
  for (const [department, color] of Object.entries(COLORS)) {
    assert.equal(lib.departmentColor(department), color, department);
    assert.equal(lib.departmentColor(department.toLowerCase()), color, department + " lower");
    assert.equal(lib.departmentColor("  " + department + "  "), color, department + " trimmed");
    const svg = svgFromSrc(lib.personIconSrc(department));
    assert.match(svg, new RegExp(`viewBox="0 0 64 64"`));
    assert.equal((svg.match(new RegExp(`fill="${color}"`, "g")) || []).length, 2, department + " fill on head and bust");
    assert.doesNotMatch(svg, /fill="none"|stroke=/);
  }
  assert.equal(lib.departmentColor("r&m"), COLORS["R&M"]);
  assert.equal(lib.departmentColor("MANAGEMENT"), COLORS.Management);
  for (const department of ["", "   ", null, undefined, "Staff", "SCPLX", "Operations", "yard"]) {
    assert.equal(lib.departmentColor(department), MUTED, String(department));
    assert.match(svgFromSrc(lib.personIconSrc(department)), new RegExp(`fill="${MUTED}"`));
  }
});

test("apply paints the person icon first when there is no photo", () => {
  const { DowntimeStaffImages: lib } = loadLibrary();
  const img = imgStub({ alt: "Jan photo" });
  lib.apply(img, "Jan", { department: "SCPL" });
  assert.equal(img.src, lib.personIconSrc("SCPL"));
  assert.equal(img.alt, "Jan · SCPL");
  const bare = imgStub();
  lib.apply(bare, "Mo", {});
  assert.equal(bare.src, lib.personIconSrc(""));
  assert.equal(bare.alt, "Mo");
});

test("a profile photo wins over the icon and photoPath", async () => {
  let readCalls = 0;
  const window = loadLibrary({
    signedStaffPhotoRead: async () => {
      readCalls += 1;
      return { url: "https://example.test/ignored.jpg" };
    },
  });
  const lib = window.DowntimeStaffImages;
  const img = imgStub({ alt: "Jan photo" });
  lib.apply(img, "Jan", { department: "Traffic", photo: "data:image/jpeg;base64,AAA", photoPath: "staff/jan.png" });
  assert.equal(img.src, "data:image/jpeg;base64,AAA");
  assert.equal(img.alt, "Jan photo");
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.equal(readCalls, 0, "photoPath is not fetched when a photo is already present");
  assert.equal(img.src, "data:image/jpeg;base64,AAA");
});

test("photo onerror restores the person icon and does not loop", () => {
  const { DowntimeStaffImages: lib } = loadLibrary();
  const img = imgStub();
  lib.apply(img, "Jan", { department: "SCFL", photo: "https://example.test/broken.jpg" });
  assert.equal(img.src, "https://example.test/broken.jpg");
  assert.equal(typeof img.onerror, "function");
  img.onerror();
  assert.equal(img.src, lib.personIconSrc("SCFL"));
  assert.equal(img.onerror, null);
  assert.equal(img.alt, "Jan · SCFL");
});

test("photoPath starts as the person icon then becomes the signed URL", async () => {
  let resolveRead;
  const window = loadLibrary({
    signedStaffPhotoRead: (path) => {
      assert.equal(path, "staff/jan.png");
      return new Promise((resolve) => {
        resolveRead = resolve;
      });
    },
  });
  const lib = window.DowntimeStaffImages;
  const img = imgStub();
  lib.apply(img, "Jan", { department: "R&M", photoPath: "staff/jan.png" });
  assert.equal(img.src, lib.personIconSrc("R&M"));
  assert.equal(img.alt, "Jan · R&M");
  resolveRead({ url: "https://example.test/signed.jpg" });
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.equal(img.src, "https://example.test/signed.jpg");
  assert.equal(img.alt, "Jan photo");
});

test("a failed or empty photoPath read keeps the person icon", async () => {
  const failing = loadLibrary({
    signedStaffPhotoRead: async () => {
      throw new Error("not found");
    },
  }).DowntimeStaffImages;
  const failed = imgStub();
  failing.apply(failed, "Jan", { department: "Management", photoPath: "staff/missing.png" });
  const icon = failing.personIconSrc("Management");
  assert.equal(failed.src, icon);
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.equal(failed.src, icon);
  assert.equal(failed.alt, "Jan · Management");

  const empty = loadLibrary({
    signedStaffPhotoRead: async () => ({}),
  }).DowntimeStaffImages;
  const blank = imgStub();
  empty.apply(blank, "Jan", { department: "Management", photoPath: "staff/missing.png" });
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.equal(blank.src, empty.personIconSrc("Management"));

  const disconnected = loadLibrary({
    signedStaffPhotoRead: async () => ({ url: "https://example.test/late.jpg" }),
  }).DowntimeStaffImages;
  const stale = imgStub({ isConnected: false });
  disconnected.apply(stale, "Jan", { department: "Management", photoPath: "staff/jan.png" });
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.equal(stale.src, disconnected.personIconSrc("Management"));
});

test("the existing library API is unchanged and the profile modal reapplies the icon when department changes", () => {
  const { DowntimeStaffImages: lib } = loadLibrary();
  assert.equal(typeof lib.registry, "object");
  assert.equal(lib.resolve(), null);
  assert.equal(typeof lib.setVersion, "function");
  assert.equal(typeof lib.apply, "function");
  lib.setVersion("Jan", "sha");
  assert.match(
    runtime,
    /\$\('smDepartment'\)\.onchange=\(\)=>\{staffDepartmentControls\(\);\$\('smSave'\)\.disabled=false;if\(!pendingOperatorPhotos\.modal&&!profile\.photo&&!profile\.photoPath&&window\.DowntimeStaffImages\)window\.DowntimeStaffImages\.apply\(\$\('smPreview'\),name,Object\.assign\(\{\},profile,\{department:\$\('smDepartment'\)\.value\}\)\)\}/,
  );
});

console.log("PASS: staff department person icons");

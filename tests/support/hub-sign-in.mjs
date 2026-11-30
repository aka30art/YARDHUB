// The WS PILOT user is signed out on every refresh and new tab (the company stays signed in).
// After a reload, tests sign the same test user back in on the PIN screen when it is shown.
export async function hubOrPin(page, timeout = 30000) {
  const handle = await page.waitForFunction(() => {
    if (document.documentElement.classList.contains("yardhub-booting")) return false;
    const hub = document.getElementById("yardHub");
    if (hub && !hub.hidden && getComputedStyle(hub).display !== "none" && hub.getBoundingClientRect().height > 0) return "hub";
    const select = document.getElementById("centralUsername");
    if (select && select.getBoundingClientRect().height > 0 && select.options.length > 1) return "pin";
    return false;
  }, null, { timeout });
  return handle.jsonValue();
}
export async function signInAgainIfAsked(page, { user = "DEV", pin = "2468", timeout = 30000 } = {}) {
  if (await hubOrPin(page, timeout) === "hub") return "hub";
  await page.waitForFunction(u => [...document.querySelectorAll("#centralUsername option")].some(o => o.value === u), user, { timeout });
  await page.selectOption("#centralUsername", user);
  for (const digit of String(pin)) await page.click('[data-pinpad="teamPin"] [data-key="' + digit + '"]');
  await page.click("#unlockBtn");
  await page.locator("#yardHub").waitFor({ state: "visible", timeout });
  return "pin";
}
// R&M opens in the page (no navigation): its screens run in #rmWorkspaceFrame over the hidden hub.
export async function rmFrame(page, timeout = 30000) {
  const handle = await page.waitForSelector("#rmWorkspace:not([hidden]) #rmWorkspaceFrame", { timeout });
  const frame = await handle.contentFrame();
  await frame.waitForLoadState("domcontentloaded");
  return frame;
}
export async function openRmInPage(page, timeout = 30000) {
  const urlBefore = page.url();
  await page.click("#launchRepairMaintenanceBtn");
  const frame = await rmFrame(page, timeout);
  await frame.locator("#selectorView, #accessDenied.show").first().waitFor({ state: "visible", timeout });
  if (page.url() !== urlBefore) throw new Error("R&M navigated the page: " + page.url());
  return frame;
}
// A page-like view of the R&M frame: queries run in the frame, screenshots and keys on the page.
export function frameView(page, frame) {
  return {
    frame,
    evaluate: (...args) => frame.evaluate(...args),
    waitForFunction: (...args) => frame.waitForFunction(...args),
    locator: selector => frame.locator(selector),
    click: (...args) => frame.click(...args),
    fill: (...args) => frame.fill(...args),
    waitForTimeout: ms => page.waitForTimeout(ms),
    waitForLoadState: (...args) => frame.waitForLoadState(...args),
    screenshot: options => page.screenshot(options),
    keyboard: page.keyboard,
    url: () => frame.url()
  };
}

// WS PILOT automatic refresh (GitHub only, not realtime).
// While the page is visible it asks GitHub adaptively (5 s, backing off to 15 s unchanged) whether the data branch moved, using a
// conditional request (304 when unchanged, no body, no data read, no re-render). Only when the
// branch moved, and only when it is safe (no unsynced or in-flight local save, nobody typing in a
// form or editing in an open dialog), it runs the page's normal refresh path silently.
// Commits this device made itself are recognised and do not trigger a reload.
// Paused while the tab is hidden; checks immediately when the page is shown or focused again.
// Backs off on GitHub rate limits (Retry-After, else 30 s, 60 s, 120 s, 240 s, max 5 min).
(() => {
  'use strict';
  const DEFAULT_INTERVAL_MS = 5000;
  const MAX_INTERVAL_MS = 15000;
  const FAILURE_NOTE = 'Refresh WS PILOT data · automatic check paused, retrying';
  const EDIT_OVERLAYS = ['.modalback.show', '#gatelogModal:not([hidden])', 'body.gatelog-modal-open', '.overlay.open', '#yardHubUserModal:not([hidden])', '#yardHubRoleModal:not([hidden])'];
  const TEXT_INPUT = /^(text|search|email|number|tel|url|password|date|time|datetime-local|month|week)$/i;
  let run = null;
  const stats = { checks: 0, notModified: 0, changes: 0, applies: 0, deferred: 0, ownWrites: 0, failures: 0 };

  function intervalMs() {
    const override = Number(globalThis.YARDHUB_GITHUB_AUTO_REFRESH_INTERVAL_MS ?? globalThis.YARDHUB_AUTO_REFRESH_INTERVAL_MS);
    return Number.isFinite(override) && override >= 250 ? override : DEFAULT_INTERVAL_MS;
  }
  function visible() { return document.visibilityState === 'visible'; }
  function isEditing() {
    const el = document.activeElement;
    if (el && el !== document.body) {
      if (el.isContentEditable) return true;
      if (el.tagName === 'TEXTAREA' && !el.readOnly && !el.disabled) return true;
      if (el.tagName === 'SELECT' && !el.disabled) return true;
      if (el.tagName === 'INPUT' && !el.readOnly && !el.disabled && TEXT_INPUT.test(el.type || 'text')) return true;
    }
    return EDIT_OVERLAYS.some(selector => {
      const node = document.querySelector(selector);
      return !!node && getComputedStyle(node).display !== 'none';
    });
  }
  function refreshButtons() { return document.querySelectorAll('[data-yardhub-refresh],#rmRefreshBtn'); }
  function noteFailure(on) {
    refreshButtons().forEach(button => {
      if (on) { if (button.disabled) return; button.dataset.autoRefreshNote = '1'; button.title = FAILURE_NOTE; }
      else if (button.dataset.autoRefreshNote) { delete button.dataset.autoRefreshNote; button.title = 'Refresh WS PILOT data'; }
    });
  }
  function backoffMs(error, failures) {
    const status = Number(error?.status) || 0;
    const retryAfter = Number(error?.details?.retryAfterSeconds);
    if (status === 403 || status === 429) {
      if (Number.isFinite(retryAfter) && retryAfter > 0) return Math.min(retryAfter * 1000, 300000);
      return Math.min([30000, 60000, 120000, 240000][Math.min(failures - 1, 3)], 300000);
    }
    return Math.min(intervalMs() * 2 ** failures, 60000);
  }

  function start({ store, apply, canApply = () => true } = {}) {
    if (!store || typeof store.getHeadSha !== 'function' || typeof apply !== 'function') return false;
    stop();
    const self = { store, apply, canApply, appliedSha: store.cachedHeadSha?.() || null, timer: null, busy: false, failures: 0, lastCheck: 0, stopped: false, currentIntervalMs: intervalMs() };
    run = self;
    // A change is "already here" when it is this device's own commit chain on top of what it applied.
    const ownChain = sha => {
      let cursor = sha;
      for (let i = 0; i < 100 && cursor; i++) {
        if (cursor === self.appliedSha) return true;
        cursor = store.ownCommitParent?.(cursor) || null;
      }
      return false;
    };
    const schedule = delay => {
      clearTimeout(self.timer); self.timer = null;
      if (self.stopped || !visible()) return;
      self.timer = setTimeout(tick, delay);
    };
    async function tick() {
      if (self.stopped || self.busy) return;
      if (!visible()) { schedule(0); return; }
      self.busy = true; self.lastCheck = Date.now();
      let delay = self.currentIntervalMs;
      try {
        stats.checks++;
        const head = await store.getHeadSha();
        const cached = store.cachedHeadSha?.() || null;
        if (head.notModified) stats.notModified++;
        if (self.failures) { self.failures = 0; noteFailure(false); }
        // Already shown: this SHA, or this device's own commit chain (the write already updated the UI).
        // A matching local cache is not enough: another call may have read GitHub without redrawing this page.
        if (head.sha === self.appliedSha || ownChain(head.sha)) {
          if (head.sha !== self.appliedSha && ownChain(head.sha)) stats.ownWrites++;
          self.appliedSha = head.sha;
          self.currentIntervalMs = Math.min(MAX_INTERVAL_MS, Math.max(intervalMs(), self.currentIntervalMs * 1.5));
          delay = self.currentIntervalMs;
        } else {
          self.currentIntervalMs = intervalMs(); delay = self.currentIntervalMs;
          stats.changes++;
          if (globalThis.YARDHUB_GITHUB_OFFLINE === true || !self.canApply() || isEditing()) stats.deferred++;
          else if (await self.apply()) { stats.applies++; self.appliedSha = store.cachedHeadSha?.() || head.sha; }
          else stats.deferred++;
        }
      } catch (error) {
        self.failures++; stats.failures++;
        delay = backoffMs(error, self.failures);
        if (self.failures >= 3) noteFailure(true);
      } finally {
        self.busy = false;
        if (run === self) schedule(delay);
      }
    }
    self.tick = tick;
    self.checkSoon = () => {
      if (self.stopped || !visible()) return;
      if (Date.now() - self.lastCheck < 500) return;
      schedule(0);
    };
    // Coming back to the app always checks now, even after a rate-limit back-off (a 429 then backs off again).
    self.onVisibility = () => {
      if (!visible()) { clearTimeout(self.timer); self.timer = null; return; }
      schedule(0);
    };
    self.onFocusOut = () => { if (!self.stopped && visible() && !self.failures) schedule(400); };
    document.addEventListener('visibilitychange', self.onVisibility);
    window.addEventListener('pageshow', self.checkSoon);
    window.addEventListener('focus', self.checkSoon);
    document.addEventListener('focusout', self.onFocusOut);
    schedule(0);
    return true;
  }
  function stop() {
    const self = run; run = null;
    if (!self) return;
    self.stopped = true; clearTimeout(self.timer);
    document.removeEventListener('visibilitychange', self.onVisibility);
    window.removeEventListener('pageshow', self.checkSoon);
    window.removeEventListener('focus', self.checkSoon);
    document.removeEventListener('focusout', self.onFocusOut);
    noteFailure(false);
  }
  window.YardHubAutoRefresh = Object.freeze({
    start, stop, isEditing,
    checkNow() { if (run) run.checkSoon(); },
    get running() { return !!run; },
    get busy() { return !!run?.busy; },
    get scheduled() { return !!run?.timer; },
    get appliedSha() { return run?.appliedSha || null; },
    stats
  });
})();

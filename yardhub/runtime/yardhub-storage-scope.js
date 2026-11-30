/* YARDHUB browser-storage isolation.
   GitHub Pages serves every repository of an account from the same origin
   (https://<owner>.github.io). Without isolation, YARDHUB would read the
   localStorage/sessionStorage/IndexedDB left behind by the DOWNTIME or DowntimeUI
   sites in the same browser (their records, users, staff, presets and saved
   GitHub connection). This script must load before any other script: it scopes
   every Storage key and IndexedDB database name to YARDHUB so nothing from the
   other apps is ever read or transferred. */
(function(){
  "use strict";
  if (window.__YARDHUB_STORAGE_SCOPED__) return;
  var BASE_PREFIX = "YARDHUB.app::";
  var COMPANY_PREFIX = BASE_PREFIX + "co.";
  var IDB_BASE = "yardhub-app::";
  var IDB_COMPANY = IDB_BASE + "co.";
  var ACTIVE_COMPANY_KEY = "yardhub:platform:active-company:v1";
  var PREFIX = BASE_PREFIX;
  var proto = window.Storage && window.Storage.prototype;
  /* Multi-company (platform) mode only: when this browser is signed in to a
     company, every Storage key and IndexedDB name is additionally scoped to that
     company, so one company can never read another company's cached data. The
     marker lives in this browser's localStorage, so the company stays signed in after a
     refresh, in a new tab and after the browser restarts, until LOG OUT COMPANY.
     A marker left in sessionStorage by an earlier version is still read once.
     Without a marker nothing changes. */
  var activeCompany = null;
  if (proto) {
    try {
      var marker = proto.getItem.call(window.localStorage, BASE_PREFIX + ACTIVE_COMPANY_KEY);
      if (!marker) marker = proto.getItem.call(window.sessionStorage, BASE_PREFIX + ACTIVE_COMPANY_KEY);
      if (marker && /^[a-z0-9-]{8,64}$/.test(marker)) activeCompany = marker;
    } catch (error) { activeCompany = null; }
  }
  if (activeCompany) PREFIX = COMPANY_PREFIX + activeCompany + "::";
  if (proto) {
    var get = proto.getItem, set = proto.setItem, remove = proto.removeItem, keyAt = proto.key;
    var lengthDesc = Object.getOwnPropertyDescriptor(proto, "length");
    var rawLength = function(store){ return lengthDesc && lengthDesc.get ? lengthDesc.get.call(store) : 0; };
    var rawKeys = function(store){
      var keys = [], total = rawLength(store);
      for (var i = 0; i < total; i++) { var k = keyAt.call(store, i); if (typeof k === "string") keys.push(k); }
      return keys;
    };
    var ownKeys = function(store){
      var keys = [], total = rawLength(store);
      for (var i = 0; i < total; i++) {
        var k = keyAt.call(store, i);
        if (typeof k === "string" && k.indexOf(PREFIX) === 0 && (activeCompany || k.indexOf(COMPANY_PREFIX) !== 0)) keys.push(k.slice(PREFIX.length));
      }
      return keys;
    };
    proto.getItem = function(k){ return get.call(this, PREFIX + String(k)); };
    proto.setItem = function(k, v){ return set.call(this, PREFIX + String(k), v); };
    proto.removeItem = function(k){ return remove.call(this, PREFIX + String(k)); };
    proto.key = function(i){ var keys = ownKeys(this); return i >= 0 && i < keys.length ? keys[i] : null; };
    proto.clear = function(){ var store = this; ownKeys(store).forEach(function(k){ remove.call(store, PREFIX + k); }); };
    Object.defineProperty(proto, "length", { configurable: true, enumerable: true, get: function(){ return ownKeys(this).length; } });
  }
  var idb = window.indexedDB;
  var rawOpen = null, rawDelete = null;
  if (idb && typeof idb.open === "function") {
    var open = idb.open.bind(idb), del = idb.deleteDatabase.bind(idb);
    rawOpen = open; rawDelete = del;
    var idbPrefix = activeCompany ? IDB_COMPANY + activeCompany + "::" : IDB_BASE;
    var scoped = function(name){ return idbPrefix + String(name); };
    try {
      idb.open = function(name, version){ return version === undefined ? open(scoped(name)) : open(scoped(name), version); };
      idb.deleteDatabase = function(name){ return del(scoped(name)); };
    } catch (error) { /* IndexedDB remains unscoped only if the browser forbids patching */ }
  }
  /* Platform API used only by the multi-company login code. */
  var stores = function(){ var out = []; try { out.push(window.localStorage); } catch (e) {} try { out.push(window.sessionStorage); } catch (e) {} return out.filter(Boolean); };
  window.YARDHUB_STORAGE_SCOPE = Object.freeze({
    activeCompany: function(){ return activeCompany; },
    setActiveCompany: function(id){
      if (!/^[a-z0-9-]{8,64}$/.test(String(id || ""))) throw new Error("Invalid company scope.");
      if (proto) {
        set.call(window.localStorage, BASE_PREFIX + ACTIVE_COMPANY_KEY, String(id));
        try { remove.call(window.sessionStorage, BASE_PREFIX + ACTIVE_COMPANY_KEY); } catch (error) { /* no session store */ }
      }
    },
    clearActiveCompany: function(){
      if (!proto) return;
      try { remove.call(window.localStorage, BASE_PREFIX + ACTIVE_COMPANY_KEY); } catch (error) { /* continue */ }
      try { remove.call(window.sessionStorage, BASE_PREFIX + ACTIVE_COMPANY_KEY); } catch (error) { /* continue */ }
    },
    getBase: function(storage, key){ return proto ? get.call(storage, BASE_PREFIX + "platform::" + String(key)) : null; },
    setBase: function(storage, key, value){ if (proto) set.call(storage, BASE_PREFIX + "platform::" + String(key), String(value)); },
    removeBase: function(storage, key){ if (proto) remove.call(storage, BASE_PREFIX + "platform::" + String(key)); },
    openBaseDatabase: function(name, version){ if (!rawOpen) throw new Error("IndexedDB unavailable"); return rawOpen(IDB_BASE + "platform::" + String(name), version); },
    deleteBaseDatabase: function(name){ return rawDelete ? rawDelete(IDB_BASE + "platform::" + String(name)) : null; },
    /* Remove every company-scoped key and database except the given company (or all). */
    purgeCompanies: function(exceptId){
      var keep = exceptId ? COMPANY_PREFIX + exceptId + "::" : null, removed = 0;
      if (proto) stores().forEach(function(store){
        rawKeys(store).forEach(function(k){
          if (k.indexOf(COMPANY_PREFIX) === 0 && (!keep || k.indexOf(keep) !== 0)) { remove.call(store, k); removed++; }
        });
      });
      var keepDb = exceptId ? IDB_COMPANY + exceptId + "::" : null;
      if (idb && typeof idb.databases === "function" && rawDelete) {
        try { idb.databases().then(function(list){ (list || []).forEach(function(db){ var n = String(db && db.name || ""); if (n.indexOf(IDB_COMPANY) === 0 && (!keepDb || n.indexOf(keepDb) !== 0)) rawDelete(n); }); }).catch(function(){}); } catch (error) { /* best effort */ }
      }
      return removed;
    }
  });
  window.__YARDHUB_STORAGE_SCOPED__ = true;
})();

/* YARDHUB data-connection readiness. Page scripts that call the in-browser GitHub
   services on load (for example standalone R&M) wait for this promise so their first
   request is never sent before the private repository connection is installed. */
(function(){
  "use strict";
  if (window.YARDHUB_WHEN_CONNECTED) return;
  var ready = new Promise(function(resolve){
    var done = function(){ resolve(true); };
    window.addEventListener("yardhub:github-connected", done, { once: true });
    window.addEventListener("yardhub:github-offline", done, { once: true });
  });
  window.YARDHUB_WHEN_CONNECTED = function(){
    return window.YARDHUB_GITHUB_CONNECTED === true ? Promise.resolve(true) : ready;
  };
})();

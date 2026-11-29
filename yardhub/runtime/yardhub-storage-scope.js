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
  var PREFIX = "YARDHUB.app::";
  var proto = window.Storage && window.Storage.prototype;
  if (proto) {
    var get = proto.getItem, set = proto.setItem, remove = proto.removeItem, keyAt = proto.key;
    var lengthDesc = Object.getOwnPropertyDescriptor(proto, "length");
    var rawLength = function(store){ return lengthDesc && lengthDesc.get ? lengthDesc.get.call(store) : 0; };
    var ownKeys = function(store){
      var keys = [], total = rawLength(store);
      for (var i = 0; i < total; i++) {
        var k = keyAt.call(store, i);
        if (typeof k === "string" && k.indexOf(PREFIX) === 0) keys.push(k.slice(PREFIX.length));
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
  if (idb && typeof idb.open === "function") {
    var open = idb.open.bind(idb), del = idb.deleteDatabase.bind(idb);
    var scoped = function(name){ return "yardhub-app::" + String(name); };
    try {
      idb.open = function(name, version){ return version === undefined ? open(scoped(name)) : open(scoped(name), version); };
      idb.deleteDatabase = function(name){ return del(scoped(name)); };
    } catch (error) { /* IndexedDB remains unscoped only if the browser forbids patching */ }
  }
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

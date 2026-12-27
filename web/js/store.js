/*
 * store.js — keeps larger data on the device between visits (the browser's IndexedDB).
 * Used for the slimmed-down WaniKani vocabulary the Reading screen needs, so it is
 * downloaded once and not on every launch. If the browser offers no storage, every
 * call quietly does nothing and the data is simply fetched again next time.
 */
(function (g) {
  'use strict';
  var WK = (g.WK = g.WK || {});
  var DB = 'kanji-lite';
  var STORE = 'kv';
  var opening = null;

  function open() {
    if (opening) return opening;
    opening = new Promise(function (resolve) {
      try {
        var req = g.indexedDB.open(DB, 1);
        req.onupgradeneeded = function () { req.result.createObjectStore(STORE); };
        req.onsuccess = function () { resolve(req.result); };
        req.onerror = function () { resolve(null); };
        req.onblocked = function () { resolve(null); };
      } catch (e) { resolve(null); }
    });
    return opening;
  }

  function run(mode, work) {
    return open().then(function (db) {
      if (!db) return null;
      return new Promise(function (resolve) {
        try {
          var tx = db.transaction(STORE, mode);
          var req = work(tx.objectStore(STORE));
          tx.oncomplete = function () { resolve(req && req.result !== undefined ? req.result : null); };
          tx.onerror = tx.onabort = function () { resolve(null); };
        } catch (e) { resolve(null); }
      });
    });
  }

  WK.store = {
    get: function (key) { return run('readonly', function (s) { return s.get(key); }); },
    set: function (key, value) { return run('readwrite', function (s) { return s.put(value, key); }); },
    clear: function () { return run('readwrite', function (s) { return s.clear(); }); }
  };
})(typeof window !== 'undefined' ? window : globalThis);

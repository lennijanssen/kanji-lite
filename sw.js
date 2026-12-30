/*
 * sw.js — service worker. Keeps a copy of the app's own files so it opens instantly
 * and still opens without a connection. It always prefers the network and asks the
 * server whether its copy is still current ("no-cache"), so a new version is picked
 * up on the next launch instead of minutes later. Calls to WaniKani are never touched.
 */
var CACHE = 'kanji-lite-v28';
// Font pieces never change, so they are kept across versions and served from the copy.
var FONTS = 'kanji-lite-fonts-1';
var SHELL = [
  './',
  'index.html',
  'styles.css',
  'fonts/fonts.css',
  'manifest.webmanifest',
  'js/kana.js',
  'js/check.js',
  'js/api.js',
  'js/demo.js',
  'js/render.js',
  'js/store.js',
  'js/reading.js',
  'js/readscreen.js',
  'js/app.js',
  'icons/icon-192.png',
  'icons/apple-touch-icon.png'
];

self.addEventListener('install', function (event) {
  event.waitUntil(
    caches.open(CACHE).then(function (cache) { return cache.addAll(SHELL); }).then(function () { return self.skipWaiting(); })
  );
});

self.addEventListener('activate', function (event) {
  event.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.filter(function (k) { return k !== CACHE && k !== FONTS; }).map(function (k) { return caches.delete(k); }));
    }).then(function () { return self.clients.claim(); })
  );
});

self.addEventListener('fetch', function (event) {
  var req = event.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  if (/\/fonts\/.+\.woff2$/.test(new URL(req.url).pathname)) {
    event.respondWith(caches.open(FONTS).then(function (cache) {
      return cache.match(req).then(function (hit) {
        return hit || fetch(req).then(function (res) {
          if (res && res.ok) cache.put(req, res.clone());
          return res;
        });
      });
    }));
    return;
  }
  event.respondWith(
    fetch(req.url, { cache: 'no-cache', credentials: 'same-origin' }).then(function (res) {
      if (res && res.ok) {
        var copy = res.clone();
        caches.open(CACHE).then(function (cache) { cache.put(req, copy); });
      }
      return res;
    }).catch(function () {
      return caches.match(req, { ignoreSearch: true }).then(function (hit) {
        return hit || caches.match('index.html');
      });
    })
  );
});

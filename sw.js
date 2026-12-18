/* sw.js — لمه: the app shell in a cache, so the site opens like an app and the
   pages still open when the network drops. The build stamp below is bumped with
   every deploy; files that carry a ?v= stamp are cached by their exact URL, so a
   new build is a new URL and never served from an old cache entry. */
var BUILD = "2026.12.18-2300";
var CACHE = "lamh-" + BUILD;
var SCOPE = new URL("./", self.location.href).pathname;

var SHELL = [
  "./",
  "./index.html",
  "./online.html",
  "./chess.html",
  "./zombie.html",
  "./mobile.css",
  "./pwa.js",
  "./manifest.json",
  "./lamh-icon-192.png",
  "./lamh-icon-512.png",
  "./lamh-icon-maskable.png",
  "./lamh-touch-icon.png"
];

self.addEventListener("install", function (event) {
  event.waitUntil(
    caches.open(CACHE).then(function (cache) {
      return Promise.all(SHELL.map(function (url) {
        return cache.add(new Request(url, { cache: "reload" })).catch(function () {});
      }));
    }).then(function () { return self.skipWaiting(); })
  );
});

self.addEventListener("activate", function (event) {
  event.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.map(function (key) {
        if (key.indexOf("lamh-") === 0 && key !== CACHE) return caches.delete(key);
      }));
    }).then(function () { return self.clients.claim(); })
  );
});

self.addEventListener("fetch", function (event) {
  var request = event.request;
  if (request.method !== "GET") return;
  var url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.indexOf(SCOPE) !== 0) return;

  /* pages: the network first, so a new deploy is never hidden behind the cache */
  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request).then(function (response) {
        var copy = response.clone();
        caches.open(CACHE).then(function (cache) { cache.put(request, copy); }).catch(function () {});
        return response;
      }).catch(function () {
        return caches.match(request).then(function (hit) {
          return hit || caches.match("./index.html");
        });
      })
    );
    return;
  }

  /* stamped assets: the URL already names the build, so the cache is safe */
  event.respondWith(
    caches.match(request).then(function (hit) {
      if (hit) return hit;
      return fetch(request).then(function (response) {
        if (response && response.status === 200 && response.type === "basic") {
          var copy = response.clone();
          caches.open(CACHE).then(function (cache) { cache.put(request, copy); }).catch(function () {});
        }
        return response;
      });
    })
  );
});

"use strict";
const CACHE = "espanol-trainer-v20";
const ASSETS = [
  "./",
  "./index.html",
  "./appendix.html",
  "./styles.css?v=3",
  "./app.js?v=3",
  "./quiz.js?v=1",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./icons/apple-touch-icon.png",
  "./icons/apple-touch-icon.png?v=2",
  "./manifest.webmanifest",
  "./manifest.webmanifest?v=2",
  "./icon.svg",
  "./data/words.json?v=1",
  "./data/words2.json?v=1",
  "./data/words3.json?v=1",
  "./data/words4.json?v=1",
  "./data/words5.json?v=1",
  "./data/words6.json?v=1",
  "./data/words7.json?v=1",
  "./data/words8.json?v=1",
  "./data/words9.json?v=1",
  "./data/words10.json?v=1",
  "./data/words11.json?v=1",
  "./data/words12.json?v=1",
  "./data/words13.json?v=1",
  "./data/words14.json?v=1",
  "./data/words15.json?v=1",
  "./data/words16.json?v=1"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) => cache.addAll(ASSETS)).then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;
  event.respondWith(
    fetch(event.request)
      .then((response) => {
        const copy = response.clone();
        caches.open(CACHE).then((cache) => cache.put(event.request, copy));
        return response;
      })
      .catch(() => caches.match(event.request, { ignoreSearch: true }))
  );
});

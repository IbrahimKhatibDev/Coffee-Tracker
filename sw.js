// Service worker: lets the installed app open offline.
//
// Strategy
// - App files: network first, so a new deploy shows up as soon as you are
//   online. The cache is only a fallback for when the network is unavailable.
// - Google Fonts: stale-while-revalidate, so fonts keep working offline once
//   they have been loaded at least once.
//
// Brew data lives in Local Storage / IndexedDB and never goes through here.
//
// Keep SHELL in sync with the files the page loads.
//
// Bump CACHE_VERSION on every deploy that changes an app file. Browsers only
// notice a new service worker when this file's bytes change, and that is what
// triggers the "New version available" toast for people who have the app open.
// Bumping it also makes every device drop its old cache.

const CACHE_VERSION = "v11";
const SHELL_CACHE = `espresso-shell-${CACHE_VERSION}`;
const FONT_CACHE = `espresso-fonts-${CACHE_VERSION}`;

const SHELL = [
  "./",
  "index.html",
  "styles.css",
  "app.js",
  "safety.js",
  "insights.js",
  "combobox.js",
  "beans.js",
  "gear.js",
  "saved-beans.js",
  "saved-page.js",
  "csv.js",
  "share-card.js",
  "compare.js",
  "zip.js",
  "favicon.svg",
  "manifest.webmanifest",
  "icons/icon-192.png",
  "icons/icon-512.png",
  "icons/icon-maskable-512.png",
  "icons/apple-touch-icon.png",
];

const FONT_HOSTS = ["fonts.googleapis.com", "fonts.gstatic.com"];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(SHELL_CACHE)
      // "reload" skips the browser's HTTP cache, so a new version never
      // precaches old copies of its own files
      .then((cache) =>
        cache.addAll(SHELL.map((path) => new Request(path, { cache: "reload" })))
      )
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  const keep = [SHELL_CACHE, FONT_CACHE];
  event.waitUntil(
    caches
      .keys()
      .then((names) =>
        Promise.all(
          names.filter((name) => !keep.includes(name)).map((name) => caches.delete(name))
        )
      )
      .then(() => self.clients.claim())
  );
});

// Opaque responses (cross-origin stylesheet without CORS) have status 0 but are
// still safe to reuse for fonts.
const isCacheable = (response) =>
  response && (response.ok || response.type === "opaque");

const networkFirst = async (request) => {
  const cache = await caches.open(SHELL_CACHE);
  try {
    // "no-cache" always revalidates with the server (a cheap 304 when nothing
    // changed), so hosts that set max-age can't serve a stale version
    const response = await fetch(request, { cache: "no-cache" });
    if (isCacheable(response)) cache.put(request, response.clone());
    return response;
  } catch (error) {
    const cached =
      (await cache.match(request, { ignoreSearch: true })) ||
      (request.mode === "navigate" ? await cache.match("index.html") : undefined);
    if (cached) return cached;
    throw error;
  }
};

const staleWhileRevalidate = async (request) => {
  const cache = await caches.open(FONT_CACHE);
  const cached = await cache.match(request);
  const refresh = fetch(request)
    .then((response) => {
      if (isCacheable(response)) cache.put(request, response.clone());
      return response;
    })
    .catch(() => undefined);
  return cached || (await refresh) || Response.error();
};

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin === self.location.origin) {
    event.respondWith(networkFirst(request));
  } else if (FONT_HOSTS.includes(url.hostname)) {
    event.respondWith(staleWhileRevalidate(request));
  }
});

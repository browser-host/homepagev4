/* ============================================================
   SW.JS — Service worker: makes the homepage installable and usable offline.

   - This site's files: network first, cached copy when offline. A deploy
     shows up on the next load, with no version number to bump.
   - CDN files (components, Lit, Quill, fonts): cached copy first, refreshed
     in the background.
   - Everything else (search, APIs): left alone.

   The homepage is cached on install. Each tool is cached when first opened.
   ============================================================ */

// Other sites on this domain share the same cache storage, so keep the prefix.
const CACHE_PREFIX = 'homepagev4-';
const SITE_CACHE = CACHE_PREFIX + 'site-v1';
const CDN_CACHE = CACHE_PREFIX + 'cdn-v1';

const CDN_HOSTS = [
  'cdn.jsdelivr.net',
  'esm.sh',
  'code.jquery.com',
  'fonts.googleapis.com',
  'fonts.gstatic.com'
];

const HOMEPAGE_FILES = [
  './',
  'index.html',
  'manifest.webmanifest',
  'homepage.css',
  'main.js',
  'JS/pwa.js',
  'Styles/Components/Components.css',
  'Styles/Components/Icons.css',
  'Styles/Tokens/base.css',
  'Styles/main.css',
  'icons/pwa/icon-192.png',
  'icons/calendar.svg',
  'icons/clipboard.svg',
  'icons/clipboard-inspect.svg',
  'icons/clock.svg',
  'icons/code.svg',
  'icons/color-picker.svg',
  'icons/computer-download.svg',
  'icons/csv.svg',
  'icons/diff.svg',
  'icons/location.svg',
  'icons/magnifying-glass.svg',
  'icons/notepad.svg',
  'icons/paint.svg',
  'icons/pdf.svg',
  'icons/picture.svg',
  'icons/planner.svg',
  'icons/pomodoro.svg',
  'icons/utf8.svg',
  'icons/viewport.svg'
];

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(SITE_CACHE);
    // One missing file shouldn't stop the whole install
    await Promise.allSettled(
      HOMEPAGE_FILES.map(file => cache.add(new Request(file, { cache: 'reload' })))
    );
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names
      .filter(name => name.startsWith(CACHE_PREFIX) && name !== SITE_CACHE && name !== CDN_CACHE)
      .map(name => caches.delete(name)));
    await self.clients.claim();
  })());
});

self.addEventListener('message', (event) => {
  if (event.data?.type !== 'cache-cdn') return;
  event.waitUntil((async () => {
    const cache = await caches.open(CDN_CACHE);
    await Promise.allSettled(event.data.urls
      .filter(url => CDN_HOSTS.includes(new URL(url).hostname))
      .map(async url => { if (!await cache.match(url)) await fetchCdn(url, cache); }));
  })());
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET' || request.headers.has('range')) return;

  const url = new URL(request.url);
  if (request.url.startsWith(self.registration.scope)) {
    event.respondWith(networkFirst(event));
  } else if (CDN_HOSTS.includes(url.hostname)) {
    event.respondWith(cacheFirst(event));
  }
});

async function networkFirst(event) {
  const { request } = event;
  const cache = await caches.open(SITE_CACHE);
  try {
    const response = await fetch(request);
    if (response.status === 200) event.waitUntil(cache.put(request, response.clone()));
    return response;
  } catch (err) {
    const cached = await cache.match(request, { ignoreSearch: request.mode === 'navigate' });
    if (cached) return cached;
    if (request.mode === 'navigate') return offlinePage();
    throw err;
  }
}

async function cacheFirst(event) {
  const cache = await caches.open(CDN_CACHE);
  const cached = await cache.match(event.request.url);
  const refresh = fetchCdn(event.request.url, cache);
  if (!cached) return refresh;
  event.waitUntil(refresh.catch(() => {}));
  return cached;
}

// Always fetched with CORS: opaque responses can't be checked for errors
// and count for several MB each against the storage quota.
async function fetchCdn(url, cache) {
  const response = await fetch(url, { mode: 'cors', credentials: 'omit' });
  if (response.status === 200) await cache.put(url, response.clone());
  return response;
}

function offlinePage() {
  return new Response(`<!DOCTYPE html>
<html lang="en">
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>Offline</title>
<body style="font-family: system-ui, sans-serif; padding: 2rem; line-height: 1.5">
<h1>You're offline</h1>
<p>Open this page once while online and it will work offline after that.</p>
<p><a href="${self.registration.scope}">Back to the homepage</a></p>`,
    { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8' } });
}

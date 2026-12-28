/* ============================================================
   PWA.JS — Registers the service worker (sw.js in the site root).
   ============================================================ */

if ('serviceWorker' in navigator) {
  window.addEventListener('load', async () => {
    try {
      await navigator.serviceWorker.register('./sw.js');
      const registration = await navigator.serviceWorker.ready;

      // On the very first visit the CDN files load before the service worker
      // exists, so hand it the list to cache. Offline then works straight away.
      const urls = performance.getEntriesByType('resource').map(entry => entry.name);
      registration.active.postMessage({ type: 'cache-cdn', urls });
    } catch (err) {
      console.error('Service worker setup failed:', err);
    }
  });
}

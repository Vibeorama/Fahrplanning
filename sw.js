// The app always starts from the saved copy, so bad wifi can't block it.
// After startup the page asks for an update: all files are fetched, and replaced only
// if every one arrived, so versions never mix. New app files must be added to SHELL.
// Choices and the schedule are stored elsewhere (store.js); never delete those here.
const CACHE = 'fahrplanning-app';
const SHELL = ['./', 'style.css', 'app.js', 'schedule.js', 'store.js', 'qr.js', 'manifest.webmanifest', 'icon.svg',
  'apple-touch-icon.png', 'icon-192.png', 'icon-512.png', 'icon-maskable.png'];

async function update() {
  const fresh = await Promise.all(SHELL.map(async f => {
    const r = await fetch(f, { cache: 'no-cache' });
    if (!r.ok) throw new Error(`${f}: HTTP ${r.status}`);
    return [f, r, await r.clone().text()];
  }));
  const cache = await caches.open(CACHE);
  let changed = false;
  for (const [f, , text] of fresh) {
    const old = await cache.match(f);
    if (!old || await old.text() !== text) changed = true;
  }
  if (changed) await Promise.all(fresh.map(([f, r]) => cache.put(f, r)));
  return changed;
}

self.addEventListener('install', e => e.waitUntil((async () => {
  const upgrade = await caches.has(CACHE);
  if (await update() && upgrade) {
    for (const c of await self.clients.matchAll({ includeUncontrolled: true })) c.postMessage('updated');
  }
  await self.skipWaiting();
})()));
self.addEventListener('activate', e => e.waitUntil(
  caches.delete('fahrplanning').then(() => self.clients.claim()))); // first release's app cache
self.addEventListener('message', e => {
  if (e.data !== 'update') return;
  e.waitUntil((async () => {
    // If this worker itself is outdated, leave it to the new one, which knows all files.
    const reg = await self.registration.update();
    if (reg?.installing || reg?.waiting || self.registration.installing || self.registration.waiting) return;
    if (await update()) e.source.postMessage('updated');
  })().catch(() => {}));
});
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  const home = new URL('./', location.href).pathname;
  const key = [home, home + 'index.html'].includes(url.pathname) ? './' : e.request;
  e.respondWith(caches.open(CACHE).then(c => c.match(key, { ignoreSearch: true })).then(hit => hit || fetch(e.request)));
});

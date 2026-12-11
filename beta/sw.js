/* Noden service worker: abre sem internet, pega versão nova quando tem internet,
   e entrega fotos/toques (/_blob/ID) do aparelho ou da nuvem da pessoa. */
const CH = '-beta';
const V = 'noden' + CH + '-2.0.8-beta';
const BLOBS = 'noden-blobs' + CH;
const MINE = CH ? /^noden-beta-\d/ : /^noden-\d/;
const CORE = ['./', 'index.html', 'config.js', 'runtime.js', 'supabase.js', 'manifest.json', 'icon-192.png', 'icon-512.png', 'wordmark.png', 'splash.gif', 'splash-end.png', 'splash-last.png'];
let cred = null;

self.addEventListener('install', e => {
  e.waitUntil(caches.open(V).then(c => Promise.all(CORE.map(u => c.add(new Request(u, { cache: 'reload' })).catch(() => {})))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== V && MINE.test(k)).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('message', e => { if (e.data && e.data.type === 'cred') cred = e.data.cred; });

async function getCred() {
  if (cred) return cred;
  try { const r = await (await caches.open(BLOBS)).match(self.location.origin + '/__nrt_cred' + CH); if (r) cred = await r.json(); } catch (e) {}
  return cred;
}
async function blob(id) {
  const key = self.location.origin + '/_blob/' + id;
  const c = await caches.open(BLOBS);
  const hit = await c.match(key);
  if (hit) return hit;
  const cr = await getCred();
  if (cr && cr.url) {
    try {
      const r = await fetch(`${cr.url}/storage/v1/object/authenticated/assets/${cr.uid}/${id}`, { headers: { Authorization: 'Bearer ' + cr.token, apikey: cr.key } });
      if (r.ok) { const body = await r.blob(); const res = new Response(body, { headers: { 'Content-Type': r.headers.get('Content-Type') || body.type || 'application/octet-stream' } }); c.put(key, res.clone()); return res; }
    } catch (e) {}
  }
  return new Response('', { status: 404 });
}
async function networkFirst(req) {
  const c = await caches.open(V);
  try {
    const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 5000);
    const r = await fetch(req, { signal: ctl.signal, cache: 'no-cache' }); clearTimeout(t);
    if (r && r.ok && r.type === 'basic') c.put(req, r.clone());
    return r;
  } catch (e) {
    const hit = await c.match(req, { ignoreSearch: true });
    if (hit) return hit;
    if (req.mode === 'navigate') { const idx = await c.match('index.html') || await c.match('./'); if (idx) return idx; }
    return new Response('Sem internet', { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
  }
}
self.addEventListener('fetch', e => {
  const req = e.request; if (req.method !== 'GET') return;
  const url = new URL(req.url);
  const m = url.origin === self.location.origin && url.pathname.match(/\/_blob\/([\w-]+)$/);
  if (m) { e.respondWith(blob(m[1])); return; }
  if (url.origin !== self.location.origin) return;
  if (/version\.json$|__nrt_cred$/.test(url.pathname)) return;
  e.respondWith(networkFirst(req));
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(cs => cs.length ? cs[0].focus() : self.clients.openWindow('./')));
});

/* Noden service worker: abre sem internet, pega versão nova quando tem internet,
   e entrega fotos/toques (/_blob/ID) do aparelho ou da nuvem da pessoa. */
const CH = '-beta';
const V = 'noden' + CH + '-3.0.17-beta';
const BLOBS = 'noden-blobs' + CH;
const MINE = CH ? /^noden-beta-\d/ : /^noden-\d/;
const BUILD='3.0.17-beta';
const PAGE='build-3.0.17-beta.html';
const PINNED=[PAGE,'config-3.0.17-beta.js','runtime-3.0.17-beta.js'];
const CORE=['supabase.js','manifest.json','icon-mint-192.png','icon-mint-512.png','icon-maskable.png','apple-touch-icon.png','splash.mp4','splash.webm','splash-end.png','wordmark-menta.png','vendor/n80/catalogo.json'];
let cred=null;
const scoped=p=>new URL(p,self.registration.scope).href;
async function installShell(){
  const c=await caches.open(V);
  for(const p of PINNED){
    const response=await fetch(scoped(p),{cache:'reload'});
    if(!response.ok)throw Error('Build incompleto: '+p);
    const body=await response.clone().text();
    if(!body.includes(BUILD))throw Error('Build incorreto: '+p);
    await c.put(scoped(p),response);
  }
  await Promise.all(CORE.map(p=>c.add(new Request(scoped(p),{cache:'reload'})).catch(()=>{})));
  await self.skipWaiting();
}
self.addEventListener('install',e=>e.waitUntil(installShell()));
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== V && MINE.test(k)).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('message', e => { if (e.data && e.data.type === 'cred') cred = e.data.cred; });

async function getCred() {
  if (cred) return cred;
  try { const r = await (await caches.open(BLOBS)).match(self.location.origin + '/__nrt_cred' + CH); if (r) cred = await r.json(); } catch (e) {}
  return cred;
}
/* arquivo da pessoa: só fotos, áudios e PDF abrem no app; o resto vira download. Nunca roda script. */
const OK_TYPES = /^(image\/(jpeg|png|gif|webp|avif|heic|heif)|audio\/(mpeg|mp4|aac|ogg|wav|x-wav|webm|flac|x-m4a)|application\/pdf)$/;
function safe(body, type) {
  type = String(type || '').split(';')[0].trim().toLowerCase();
  const ok = OK_TYPES.test(type);
  const hd = { 'Content-Type': ok ? type : 'application/octet-stream', 'X-Content-Type-Options': 'nosniff',
    'Content-Security-Policy': "default-src 'none'; img-src 'self' data: blob:; media-src 'self' blob:; style-src 'unsafe-inline'; sandbox", 'Cache-Control': 'private' };
  if (!ok) hd['Content-Disposition'] = 'attachment';
  return new Response(body, { headers: hd });
}
async function blob(id) {
  const key = self.location.origin + '/_blob/' + id;
  const c = await caches.open(BLOBS);
  const hit = await c.match(key);
  if (hit) return safe(await hit.blob(), hit.headers.get('Content-Type'));
  const cr = await getCred();
  if (cr && cr.url) {
    try {
      const r = await fetch(`${cr.url}/storage/v1/object/authenticated/assets/${cr.uid}/${id}`, { headers: { Authorization: 'Bearer ' + cr.token, apikey: cr.key } });
      if (r.ok) { const body = await r.blob(), ty = r.headers.get('Content-Type') || body.type || 'application/octet-stream'; c.put(key, new Response(body, { headers: { 'Content-Type': ty } })); return safe(body, ty); }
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
  const relative=url.pathname.slice(new URL(self.registration.scope).pathname.length);
  if(PINNED.includes(relative)){
    e.respondWith(caches.open(V).then(async c=>await c.match(scoped(relative))||fetch(req,{cache:'reload'})));return
  }
  if(req.mode==='navigate'&&(relative===''||relative==='index.html')){
    e.respondWith(caches.open(V).then(async c=>await c.match(scoped(PAGE))||networkFirst(req)));return
  }
  if(req.mode==='navigate'&&/^build-[0-9.]+-beta[.]html$/.test(relative)){
    e.respondWith(fetch(req,{cache:'reload'}).catch(()=>new Response('Conecte-se para atualizar o Noden',{status:503})));return
  }
  e.respondWith(networkFirst(req));
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(cs => cs.length ? cs[0].focus() : self.clients.openWindow('./')));
});

/* O app saiu deste endereço e foi para /noden/app/. Este service worker antigo se desliga sozinho
   e recarrega a página; o site manda quem já usa o Noden direto para o app. Não apaga nada da pessoa. */
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil((async () => {
  await self.registration.unregister();
  const cs = await self.clients.matchAll({ type: 'window' });
  cs.forEach(c => { try { c.navigate(c.url); } catch (x) {} });
})()));

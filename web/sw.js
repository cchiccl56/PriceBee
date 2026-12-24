// Never place private responses in Cache Storage.
self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()))
self.addEventListener('fetch', e => {
  if (e.request.mode === 'navigate') e.respondWith(fetch(e.request).catch(() =>
    new Response('<meta charset=utf-8><meta name=viewport content="width=device-width"><h2>PriceBee 目前離線</h2><p>請確認網路與伺服器，再重新載入。未送出的草稿會在原分頁保留。</p><a href="/">重試</a>',{headers:{'Content-Type':'text/html; charset=utf-8'}})))
})

// Держит рамку на планшете: приложение открывается без сети, обновление ставится целиком или не ставится.
// VERSION и FILES при сборке подставляет vite.config.ts.
const VERSION = "__VERSION__";
const FILES = __FILES__;
const HOME = self.registration.scope;
// На одном домене могут жить две рамки в разных папках: чужие кеши не трогаем.
const MINE = `app-${HOME}-`;
const CACHE = MINE + VERSION;

self.addEventListener('install', e => {
  // Не скачался хотя бы один файл – установка сорвётся и останется прежняя версия.
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(new URL(f, HOME), { cache: 'reload' })))));
});

self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    for (const key of await caches.keys()) if (key.startsWith(MINE) && key !== CACHE) await caches.delete(key);
    await self.clients.claim();
  })());
});

// Рамка сама говорит, когда её никто не трогает.
self.addEventListener('message', e => { if (e.data === 'activate') self.skipWaiting(); });

/** Фото из «Поделиться» ждут в кеше inbox, пока рамка их не заберёт. */
async function receive(request) {
  try {
    const files = (await request.formData()).getAll('media');
    const inbox = await caches.open(`inbox-${HOME}`);
    await Promise.all(files.map((f, i) => inbox.put(new URL(`inbox/${Date.now()}-${i}/${encodeURIComponent(f.name || 'photo')}`, HOME),
      new Response(f, { headers: { 'content-type': f.type, 'x-modified': String(f.lastModified || Date.now()) } }))));
  } catch (error) {
    console.error(error);
    return Response.redirect(new URL('?share=failed', HOME), 303);
  }
  return Response.redirect(HOME, 303);
}

self.addEventListener('fetch', e => {
  const { request } = e;
  const url = new URL(request.url);
  if (!url.href.startsWith(HOME)) return;
  if (request.method === 'POST' && url.href === new URL('share', HOME).href) return e.respondWith(receive(request));
  // Кабинет и вход живут на том же адресе, но это не рамка: им нужна сеть.
  if (/^(api|auth|cabinet)(\/|$)/.test(url.pathname.slice(new URL(HOME).pathname.length))) return;
  if (request.method !== 'GET') return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const saved = await cache.match(request.mode === 'navigate' ? new URL('index.html', HOME) : request, { ignoreSearch: true });
    return saved ?? fetch(request);
  })());
});

// Держит рамку на планшете: приложение открывается без сети, обновление ставится целиком или не ставится.
// VERSION и FILES при сборке подставляет vite.config.ts.
const VERSION = "__VERSION__";
const FILES = __FILES__;
const CACHE = `app-${VERSION}`;
const HOME = self.registration.scope;

self.addEventListener('install', e => {
  // Не скачался хотя бы один файл – установка сорвётся и останется прежняя версия.
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(new URL(f, HOME), { cache: 'reload' })))));
});

self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    for (const key of await caches.keys()) if (key.startsWith('app-') && key !== CACHE) await caches.delete(key);
    await self.clients.claim();
  })());
});

// Рамка сама говорит, когда её никто не трогает.
self.addEventListener('message', e => { if (e.data === 'activate') self.skipWaiting(); });

/** Фото из «Поделиться» ждут в кеше inbox, пока рамка их не заберёт. */
async function receive(request) {
  try {
    const files = (await request.formData()).getAll('media');
    const inbox = await caches.open('inbox');
    await Promise.all(files.map((f, i) => inbox.put(new URL(`inbox/${Date.now()}-${i}/${encodeURIComponent(f.name || 'photo')}`, HOME),
      new Response(f, { headers: { 'content-type': f.type, 'x-modified': String(f.lastModified || Date.now()) } }))));
  } catch (error) { console.error(error); }
  return Response.redirect(HOME, 303);
}

self.addEventListener('fetch', e => {
  const { request } = e;
  const url = new URL(request.url);
  if (!url.href.startsWith(HOME)) return;
  if (request.method === 'POST' && url.href === new URL('share', HOME).href) return e.respondWith(receive(request));
  if (request.method !== 'GET') return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const saved = await cache.match(request.mode === 'navigate' ? new URL('index.html', HOME) : request, { ignoreSearch: true });
    return saved ?? fetch(request);
  })());
});

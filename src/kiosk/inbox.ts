import type { Picked } from '../services/importer';

export interface Inbox { files: Picked[]; done: () => Promise<void> }

/** Фото, которые прислали через «Поделиться». Удаляются только после done(). */
export async function takeInbox(): Promise<Inbox | null> {
  if (!('caches' in globalThis)) return null;
  const cache = await caches.open(`inbox-${new URL(import.meta.env.BASE_URL, location.href).href}`);
  const keys = await cache.keys();
  const files: Picked[] = [];
  for (const key of keys) {
    const r = await cache.match(key);
    if (!r) continue;
    const name = decodeURIComponent(new URL(key.url).pathname.split('/').at(-1)!);
    files.push({ path: name, file: new File([await r.blob()], name, { type: r.headers.get('content-type') ?? '', lastModified: Number(r.headers.get('x-modified')) }) });
  }
  return files.length ? { files, done: async () => { for (const key of keys) await cache.delete(key); } } : null;
}

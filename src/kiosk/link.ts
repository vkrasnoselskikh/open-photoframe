import { createContext, useContext, useSyncExternalStore } from 'react';
import { importFiles, saveMedia, type ImportOptions } from '../services/importer';
import { makePreview } from '../services/preview';
import type { Album, Media } from '../domain/types';
import type { Store } from '../store/store';

const SAVED = 'photoframe-link';
const SYNC_MS = 60_000;
/** Зависший запрос не должен навсегда остановить обмен. */
const ANSWER_MS = 30_000;
/** Превью идут пачками, чтобы не задерживать новые фото. */
const BATCH = 100;
const NEXT_BATCH_MS = 500;
const FILE_MS = 10 * 60_000;

export interface LinkState {
  code: { code: string; expiresAt: string } | null;
  bound: { name: string; owner: string } | null;
  lastSyncAt: string | null;
  /** Сколько снимков ещё не скачано. */
  left: number;
  problem: 'offline' | 'full' | null;
  /** Показывать ли фото и альбомы в кабинете. */
  share: boolean;
}
export interface Link {
  /** Адрес, который человек открывает на телефоне. */
  cabinet: string;
  get(): LinkState;
  subscribe(f: () => void): () => void;
  /** Берёт код, если действующего нет. */
  askCode(): Promise<void>;
  sync(): Promise<void>;
  /** false – сервер не ответил, рамка осталась привязанной. */
  unbind(): Promise<boolean>;
  setShare(on: boolean): void;
  start(): void;
  close(): void;
}
interface Options extends Pick<ImportOptions, 'decode' | 'put'> { server: string; store: Store; fetch?: typeof fetch; preview?: (m: Media) => Promise<Blob | null> }
interface Saved { token: string | null; bound: LinkState['bound']; lastSyncAt: string | null;
  share: boolean;
  /** Выключили показ, но сервер ещё не стёр превью. */
  wipe: boolean;
  /** До какой правки альбомов дочитали и что отправили сами. */
  rev: number; sent: Record<string, string> }
const EMPTY: Omit<Saved, 'share' | 'wipe'> = { bound: null, lastSyncAt: null, token: null, rev: 0, sent: {} };
const FRESH: Saved = { ...EMPTY, share: true, wipe: false };
interface Item { id: string; kind: 'photo' | 'video'; name: string; takenAt: string | null }

/** Сервер больше не знает эту рамку: её отвязали. */
class Unknown extends Error {}

/** Короткая метка содержимого: по ней видно, что изменилось. */
function mark(x: unknown): string {
  let h = 5381;
  for (const c of JSON.stringify(x)) h = (Math.imul(h, 33) ^ c.codePointAt(0)!) >>> 0;
  return h.toString(36);
}
const describe = (m: Media) => ({ kind: m.kind, takenAt: m.takenAt, place: m.place ?? null, country: m.country ?? null, folder: m.folder ?? null, topics: m.topics });
const base64 = async (b: Blob) => { const url = await new Promise<string>((done, fail) => { const r = new FileReader(); r.onload = () => done(r.result as string); r.onerror = () => fail(r.error!); r.readAsDataURL(b); }); return url.slice(url.indexOf(',') + 1); };

export function createLink({ server, store, fetch = (...a) => globalThis.fetch(...a), decode, put, preview = makePreview }: Options): Link {
  let saved: Saved = FRESH;
  try { saved = { ...saved, ...JSON.parse(localStorage.getItem(SAVED) ?? '{}') as Partial<Saved> }; } catch { /* испорчено: привяжут заново */ }
  let state: LinkState = { code: null, bound: saved.bound, lastSyncAt: saved.lastSyncAt, left: 0, problem: null, share: saved.share };
  const listeners = new Set<() => void>();
  const set = (patch: Partial<LinkState>) => { state = { ...state, ...patch }; listeners.forEach(f => f()); };
  const keep = (patch: Partial<Saved>) => { saved = { ...saved, ...patch }; localStorage.setItem(SAVED, JSON.stringify(saved)); };
  const forget = () => { keep({ ...EMPTY, wipe: false }); listed = null; set({ code: null, bound: null, lastSyncAt: null, left: 0, problem: null }); };

  /** Какой список фото уже сверен с сервером. */
  let listed: Media[] | null = null;

  const call = async (method: string, path = '', wait = ANSWER_MS, body?: unknown) => {
    const r = await fetch(`${server}/api/frame${path}`, { method, cache: 'no-store', body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(wait), headers: saved.token ? { authorization: `Bearer ${saved.token}` } : {} });
    if (r.status === 401) throw new Unknown();
    return r;
  };
  const read = async <T>(method: string, path = '', body?: unknown) => { const r = await call(method, path, ANSWER_MS, body); if (!r.ok) throw new Error(`Сервер ответил ${r.status}`); return await r.json() as T; };

  const download = async () => {
    const { items } = await read<{ items: Item[] }>('GET', '/items');
    let left = items.length;
    set({ left });
    for (const item of items) {
      const r = await call('GET', `/items/${item.id}/file`, FILE_MS);
      // Один снимок не отдался: пробуем остальные, к нему вернёмся в следующий раз.
      if (!r.ok) { if (r.status === 410 || r.status === 404) set({ left: --left }); continue; }
      const file = new File([await r.blob()], item.name || item.id, { type: r.headers.get('content-type') ?? '', lastModified: item.takenAt ? Date.parse(item.takenAt) : Date.now() });
      const result = await importFiles([{ file, path: file.name }], {
        source: 'google', now: new Date().toISOString(), known: new Set(store.get().frame.media.map(m => m.hash)), decode, put, save: m => saveMedia(store, m),
      });
      if (result.full) return set({ problem: 'full' });
      const mine = store.get().frame.media.find(m => m.hash === result.hashes[0]);
      await call('DELETE', `/items/${item.id}${mine ? `?media=${encodeURIComponent(mine.id)}` : ''}`);
      set({ left: --left });
    }
    set({ problem: null });
  };
  const shareAlbums = async () => {
    const { albums, goneAlbums = {} } = store.get().frame;
    const news = albums.filter(a => saved.sent[a.id] !== mark(a));
    const r = await read<{ rev: number; albums: Album[]; gone: string[] }>('POST', '/albums', {
      now: new Date().toISOString(), since: saved.rev, albums: news, gone: Object.entries(goneAlbums).map(([id, changedAt]) => ({ id, changedAt })),
    });
    const settled = [...Object.keys(goneAlbums).filter(id => !r.albums.some(a => a.id === id)), ...r.gone];
    if (r.albums.length || settled.length) store.dispatch({ type: 'mergeAlbums', albums: r.albums, gone: settled });
    // Запоминаем, только когда рамка записала альбомы: иначе после сбоя правка потерялась бы.
    await store.saved();
    const came = new Set(r.albums.map(a => a.id));
    const now = new Map(store.get().frame.albums.map(a => [a.id, a]));
    const sent: Record<string, string> = {};
    for (const [id, a] of now) { const known = came.has(id) ? mark(a) : news.some(n => n.id === id) ? mark(news.find(n => n.id === id)) : saved.sent[id]; if (known) sent[id] = known; }
    keep({ rev: r.rev, sent });
  };
  /** Возвращает true, если остались неотправленные. */
  const shareMedia = async (): Promise<boolean> => {
    const { media } = store.get().frame;
    if (media === listed) return false;
    const { items } = await read<{ items: Record<string, string> }>('GET', '/library');
    const here = new Set(media.map(m => m.id));
    const gone = Object.keys(items).filter(id => !here.has(id));
    if (gone.length) await read('POST', '/library/gone', { ids: gone });
    const news = media.filter(m => items[m.id] !== mark(describe(m)));
    for (const m of news.slice(0, BATCH)) {
      if (!saved.share) return false;
      const picture = await preview(m).catch(() => null);
      await read('PUT', `/library/${encodeURIComponent(m.id)}`, { v: mark(describe(m)), ...describe(m), preview: picture && await base64(picture) });
    }
    if (news.length > BATCH) return true;
    listed = media;
    return false;
  };
  let timer: ReturnType<typeof setInterval> | undefined;
  const now = () => void sync();
  const exchange = async () => {
    if (!saved.token) return;
    try {
      const { bound, ...who } = await read<{ bound: boolean; name: string; owner: string }>('GET');
      if (!bound) return set({ problem: null });
      if (JSON.stringify(who) !== JSON.stringify(state.bound)) { keep({ bound: who }); set({ bound: who, code: null }); }
      if (saved.wipe) { await read('DELETE', '/library'); keep({ wipe: false, rev: 0, sent: {} }); listed = null; }
      if (saved.share) await shareAlbums();
      const before = store.get().frame.media;
      await download();
      if (saved.share && store.get().frame.media !== before) await shareAlbums();
      if (saved.share && await shareMedia() && timer !== undefined) setTimeout(now, NEXT_BATCH_MS);
      const lastSyncAt = new Date().toISOString();
      keep({ lastSyncAt }); set({ lastSyncAt });
    } catch (e) {
      if (e instanceof Unknown) return forget();
      console.warn('Нет обмена с сервером:', e);
      set({ problem: 'offline' });
    }
  };
  let running: Promise<void> | null = null;
  const sync = () => running ??= (async () => {
    // Две вкладки рамки не должны качать одно и то же.
    try { if (navigator.locks) await navigator.locks.request('photoframe-sync', { ifAvailable: true }, lock => lock ? exchange() : undefined); else await exchange(); } finally { running = null; }
  })();

  return {
    cabinet: `${server}/cabinet`,
    get: () => state,
    subscribe(f) { listeners.add(f); return () => listeners.delete(f); },
    async askCode() {
      if (state.bound || (state.code && Date.parse(state.code.expiresAt) > Date.now())) return;
      try {
        const fresh = () => read<{ token?: string; code: string; expiresAt: string }>('POST', saved.token ? '/code' : '');
        const { token, ...code } = await fresh().catch((e: unknown) => { if (!(e instanceof Unknown)) throw e; forget(); return fresh(); });
        if (token) keep({ token });
        set({ code, problem: null });
      } catch (e) { console.warn('Не получили код:', e); set({ code: null, problem: 'offline' }); }
    },
    sync,
    async unbind() {
      try { await call('DELETE'); } catch (e) { if (!(e instanceof Unknown)) return false; }
      forget();
      return true;
    },
    setShare(on) { keep({ share: on, wipe: saved.wipe || !on }); set({ share: on }); now(); },
    start() { clearInterval(timer); timer = setInterval(now, SYNC_MS); window.addEventListener('online', now); now(); },
    close() { clearInterval(timer); timer = undefined; window.removeEventListener('online', now); listeners.clear(); },
  };
}

/** null – рамку собрали без сервера. */
export const LinkContext = createContext<Link | null>(null);
export const useLink = () => useContext(LinkContext);
export const useLinkState = (link: Link) => useSyncExternalStore(link.subscribe, link.get);

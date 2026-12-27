import { createContext, useContext, useSyncExternalStore } from 'react';
import { importFiles, saveMedia, type ImportOptions } from '../services/importer';
import type { Store } from '../store/store';

const SAVED = 'photoframe-link';
const SYNC_MS = 60_000;
/** Зависший запрос не должен навсегда остановить обмен. */
const ANSWER_MS = 30_000;
const FILE_MS = 10 * 60_000;

export interface LinkState {
  code: { code: string; expiresAt: string } | null;
  bound: { name: string; owner: string } | null;
  lastSyncAt: string | null;
  /** Сколько снимков ещё не скачано. */
  left: number;
  problem: 'offline' | 'full' | null;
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
  start(): void;
  close(): void;
}
interface Options extends Pick<ImportOptions, 'decode' | 'put'> { server: string; store: Store; fetch?: typeof fetch }
interface Saved { token: string | null; bound: LinkState['bound']; lastSyncAt: string | null }
interface Item { id: string; kind: 'photo' | 'video'; name: string; takenAt: string | null }

/** Сервер больше не знает эту рамку: её отвязали. */
class Unknown extends Error {}

export function createLink({ server, store, fetch = (...a) => globalThis.fetch(...a), decode, put }: Options): Link {
  let saved: Saved = { token: null, bound: null, lastSyncAt: null };
  try { saved = { ...saved, ...JSON.parse(localStorage.getItem(SAVED) ?? '{}') as Partial<Saved> }; } catch { /* испорчено: привяжут заново */ }
  let state: LinkState = { code: null, bound: saved.bound, lastSyncAt: saved.lastSyncAt, left: 0, problem: null };
  const listeners = new Set<() => void>();
  const set = (patch: Partial<LinkState>) => { state = { ...state, ...patch }; listeners.forEach(f => f()); };
  const keep = (patch: Partial<Saved>) => { saved = { ...saved, ...patch }; localStorage.setItem(SAVED, JSON.stringify(saved)); };
  const forget = () => { keep({ token: null, bound: null, lastSyncAt: null }); set({ code: null, bound: null, lastSyncAt: null, left: 0, problem: null }); };

  const call = async (method: string, path = '', wait = ANSWER_MS) => {
    const r = await fetch(`${server}/api/frame${path}`, { method, cache: 'no-store', signal: AbortSignal.timeout(wait), headers: saved.token ? { authorization: `Bearer ${saved.token}` } : {} });
    if (r.status === 401) throw new Unknown();
    return r;
  };
  const read = async <T>(method: string, path = '') => { const r = await call(method, path); if (!r.ok) throw new Error(`Сервер ответил ${r.status}`); return await r.json() as T; };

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
      await call('DELETE', `/items/${item.id}`);
      set({ left: --left });
    }
    set({ problem: null });
  };
  const exchange = async () => {
    if (!saved.token) return;
    try {
      const { bound, ...who } = await read<{ bound: boolean; name: string; owner: string }>('GET');
      if (!bound) return set({ problem: null });
      if (JSON.stringify(who) !== JSON.stringify(state.bound)) { keep({ bound: who }); set({ bound: who, code: null }); }
      await download();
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

  let timer: ReturnType<typeof setInterval> | undefined;
  const now = () => void sync();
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
    start() { clearInterval(timer); timer = setInterval(now, SYNC_MS); window.addEventListener('online', now); now(); },
    close() { clearInterval(timer); window.removeEventListener('online', now); listeners.clear(); },
  };
}

/** null – рамку собрали без сервера. */
export const LinkContext = createContext<Link | null>(null);
export const useLink = () => useContext(LinkContext);
export const useLinkState = (link: Link) => useSyncExternalStore(link.subscribe, link.get);

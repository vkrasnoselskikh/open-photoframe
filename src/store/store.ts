import { createContext, useContext, useSyncExternalStore } from 'react';
import { demoPhotos } from '../demo/photos';
import { initialState, reducer } from '../domain/reducer';
import { MODELS } from '../services/model';
import type { Action, AppState } from '../domain/types';

const TICK_MS = 5_000;

export interface Store {
  get(): AppState;
  /** false – фото не поместились в память и не добавлены. */
  dispatch(a: Action): boolean;
  /** Настоящая рамка, а не прототип с имитациями. */
  kiosk: boolean;
  /** Ждёт, пока запишется всё отправленное; отклоняется, если записать не удалось. */
  saved(): Promise<void>;
  subscribe(f: () => void): () => void;
  close(): void;
}

function load(key: string): AppState {
  try {
    const saved = localStorage.getItem(key);
    if (saved) {
      const state = JSON.parse(saved) as AppState;
      // В старых сохранениях прототипа этих полей не было или они назывались иначе.
      const { settings } = initialState().frame;
      const known = state.world.llm === 'none' || state.world.llm in MODELS;
      return { ...state, frame: { ...initialState().frame, ...state.frame, settings: { ...settings, ...state.frame.settings } }, world: { ...state.world, llm: known ? state.world.llm : initialState().world.llm } };
    }
  } catch { /* испорченное сохранение: начинаем заново */ }
  const now = new Date().toISOString();
  return initialState(now, demoPhotos(now));
}

/**
 * Вкладки обмениваются действиями, а не состоянием; время действия рассылается вместе с ним,
 * поэтому результат во всех вкладках одинаковый.
 */
export interface Kiosk { initial: AppState; save(next: AppState): Promise<void> }

export function createStore(name: string, kiosk?: Kiosk): Store {
  let state = kiosk?.initial ?? load(name);
  let writing: Promise<void> = Promise.resolve();
  const listeners = new Set<() => void>();
  const channel = new BroadcastChannel(name);

  const apply = (action: Action, now: string) => {
    state = reducer({ ...state, world: { ...state.world, now } }, action);
    listeners.forEach(f => f());
  };
  const clock = (action: Action) => {
    const offset = action.type === 'reset' ? 0
      : action.type === 'setWorld' ? action.patch.clockOffset ?? state.world.clockOffset : state.world.clockOffset;
    return new Date(Date.now() + offset).toISOString();
  };

  channel.onmessage = (e: MessageEvent<{ action: Action; now: string }>) => apply(e.data.action, e.data.now);
  const timer = setInterval(() => apply({ type: 'tick' }, clock({ type: 'tick' })), TICK_MS);

  return {
    kiosk: kiosk !== undefined,
    saved: () => writing,
    get: () => state,
    dispatch(action) {
      const now = clock(action);
      const before = state;
      state = reducer({ ...state, world: { ...state.world, now } }, action);
      if (kiosk) {
        const next = state;
        // Записи идут по очереди; неудачная не мешает следующим.
        writing = writing.catch(() => {}).then(() => kiosk.save(next));
        writing.catch(() => {});
      } else {
        let saved = true;
        try { localStorage.setItem(name, JSON.stringify(state)); } catch { saved = false; }
        if (!saved && action.type === 'addMedia' && action.media.length) { state = before; return false; }
      }
      listeners.forEach(f => f());
      channel.postMessage({ action, now });
      return true;
    },
    subscribe(f) { listeners.add(f); return () => listeners.delete(f); },
    close() { clearInterval(timer); channel.close(); },
  };
}

export const StoreContext = createContext<Store | null>(null);

export function useStore(): Store {
  const store = useContext(StoreContext);
  if (!store) throw new Error('StoreContext не задан');
  return store;
}

/** Селектор должен возвращать часть состояния, а не новый объект. */
export function useApp<T>(select: (s: AppState) => T): T {
  const store = useStore();
  return useSyncExternalStore(store.subscribe, () => select(store.get()));
}

/** Настоящая рамка: показываем только то, что действительно работает. */
export const useKiosk = () => useStore().kiosk;
export const useDispatch = () => useStore().dispatch;

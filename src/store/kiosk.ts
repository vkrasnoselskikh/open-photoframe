import { initialState } from '../domain/reducer';
import type { AppState, FrameState, Media } from '../domain/types';
import { openBucketDb } from './blobs';
import { createStore, type Store } from './store';

const SETTINGS = 'photoframe-settings';
/** Всё, кроме фото и настроек, лежит одной записью: оно небольшое. */
const REST = ['onboarded', 'people', 'albums', 'goneAlbums', 'greetings'] as const;
type Saved = Pick<FrameState, 'settings' | 'settingsChangedAt'>;

function loadSettings(base: Saved): Saved {
  try {
    const saved = JSON.parse(localStorage.getItem(SETTINGS) ?? 'null') as Saved | null;
    if (saved) return { settings: { ...base.settings, ...saved.settings }, settingsChangedAt: saved.settingsChangedAt };
  } catch { /* испорчены: берём настройки по умолчанию, фото на месте */ }
  return { settings: base.settings, settingsChangedAt: base.settingsChangedAt };
}

/** Настоящая рамка: список фото – в бакете рядом с файлами, настройки – в localStorage. */
export async function openKiosk(): Promise<Store> {
  const db = await openBucketDb('library', ['media', 'state']);
  const first = initialState();
  const rest = (await db.get('state', 'rest')) as Partial<FrameState> | undefined;
  const media = (await db.getAll('media')) as Media[];
  const initial: AppState = { ...first, frame: { ...first.frame, ...rest, media, ...loadSettings(first.frame) } };

  // Сравниваем с последним записанным: после неудачи следующая запись догонит пропущенное.
  let a = initial.frame;
  const save = async ({ frame: b }: AppState) => {
    const { settings, settingsChangedAt } = b;
    if (a.settings !== settings) localStorage.setItem(SETTINGS, JSON.stringify({ settings, settingsChangedAt }));
    const restChanged = REST.some(k => a[k] !== b[k]);
    if (a.media === b.media && !restChanged) { a = b; return; }
    const before = new Set(a.media);
    const left = new Set(b.media.map(m => m.id));
    const tx = db.transaction(['media', 'state'], 'readwrite', { durability: 'strict' });
    for (const m of b.media) if (!before.has(m)) void tx.objectStore('media').put(m, m.id);
    for (const m of a.media) if (!left.has(m.id)) void tx.objectStore('media').delete(m.id);
    if (restChanged) void tx.objectStore('state').put(Object.fromEntries(REST.map(k => [k, b[k]])), 'rest');
    await tx.done;
    a = b;
  };
  const store = createStore('photoframe-kiosk', { initial, save });
  return { ...store, close() { store.close(); db.close(); } };
}

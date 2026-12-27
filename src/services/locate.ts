import exifr from 'exifr';
import type { Media } from '../domain/types';
import { getBlob } from '../store/blobs';
import type { Store } from '../store/store';
import { openPlaces, type FindPlace } from './places';

export type Gps = (f: Blob) => Promise<[lat: number, lon: number] | null>;
export type Located = Pick<Media, 'place' | 'country' | 'located'>;

export const readGps: Gps = async f => {
  try {
    const at = await exifr.gps(f) as { latitude: number; longitude: number } | undefined;
    // 0, 0 пишут камеры, которые ещё не поймали спутники.
    if (at && Number.isFinite(at.latitude) && Number.isFinite(at.longitude) && (at.latitude || at.longitude)) return [at.latitude, at.longitude];
  } catch { /* нет EXIF */ }
  return null;
};

/** Список городов большой: открываем его один раз и только когда встретились координаты. */
export function createLocator(gps: Gps = readGps, places: () => Promise<FindPlace> = openPlaces): (f: Blob) => Promise<Located> {
  let opened: Promise<FindPlace> | null = null;
  return async f => {
    const at = await gps(f);
    if (!at) return { located: true };
    try { return { ...(await (opened ??= places()))(...at), located: true }; } catch { return {}; }
  };
}

const BATCH = 20;

/** Находит место фото, которые скопировали до того, как рамка научилась его определять. */
export async function locateOld(store: Store, o: { read?: (key: string) => Promise<Blob | undefined>; gps?: Gps; places?: () => Promise<FindPlace>; stopped?: () => boolean } = {}): Promise<void> {
  const { read = getBlob, stopped = () => false } = o;
  const locate = createLocator(o.gps, o.places);
  let batch: Record<string, Located> = {};
  const flush = () => { if (Object.keys(batch).length) store.dispatch({ type: 'locate', found: batch }); batch = {}; };
  for (const m of store.get().frame.media) {
    if (stopped()) return;
    if (m.located || m.kind !== 'photo' || m.src.type !== 'blob') continue;
    const file = await read(m.src.key);
    const found = file && await locate(file);
    if (!found?.located) continue;
    batch[m.id] = found;
    if (Object.keys(batch).length >= BATCH) flush();
  }
  flush();
}

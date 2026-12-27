import exifr from 'exifr';
import { localIso } from '../domain/dates';
import type { Id, Media } from '../domain/types';
import { putBlob } from '../store/blobs';
import type { Store } from '../store/store';
import { createLocator, type Gps } from './locate';
import type { FindPlace } from './places';

export interface ImportOptions {
  source: Id;
  now: string;
  /** Хеши того, что уже есть на рамке. */
  known: Set<string>;
  decode?: (f: File) => Promise<boolean>;
  put?: (key: string, b: Blob) => Promise<void>;
  gps?: Gps;
  places?: () => Promise<FindPlace>;
  /** Записывает готовую пачку в список фото и говорит, сколько поместилось. */
  save?: (media: Media[]) => Promise<number>;
  onProgress?: (done: number, total: number) => void;
}
export interface ImportResult { media: Media[]; /** Хеши всех принятых файлов, и тех, что уже были. */ hashes: string[]; skipped: number; duplicates: number; full: boolean }

/** Путь передаём отдельно: при пересылке между вкладками браузер теряет webkitRelativePath. */
export interface Picked { file: File; path: string }
export const pick = (files: Iterable<File>): Picked[] => [...files].map(file => ({ file, path: file.webkitRelativePath || file.name }));

const isHidden = (f: File) => f.name.startsWith('.');
export const looksLikeMedia = (f: File) => !isHidden(f) && (/^(image|video)\//.test(f.type) || /\.(heic|heif)$/i.test(f.name));
export const folderOf = (p: Picked): string | undefined => p.path.split('/').slice(0, -1).at(-1) || undefined;

const VIDEO_TIMEOUT_MS = 8_000;

/** Проверяет, что браузер действительно может показать файл: например, HEIC открывается не везде. */
export async function canShow(f: File): Promise<boolean> {
  if (!f.type.startsWith('video/')) {
    try { (await createImageBitmap(f)).close(); return true; } catch { return false; }
  }
  const url = URL.createObjectURL(f);
  try {
    return await new Promise<boolean>(resolve => {
      const video = document.createElement('video');
      const timer = setTimeout(() => resolve(false), VIDEO_TIMEOUT_MS);
      const finish = (ok: boolean) => { clearTimeout(timer); resolve(ok); };
      video.onloadedmetadata = () => finish(true);
      video.onerror = () => finish(false);
      video.preload = 'metadata';
      video.src = url;
    });
  } finally { URL.revokeObjectURL(url); }
}

const BIG = 64e6;
const EDGE = 4e6;

async function sha256(f: File): Promise<string> {
  // Большое видео в памяти уронило бы вкладку: берём размер, начало и конец.
  const whole = f.size <= BIG ? f : new Blob([String(f.size), f.slice(0, EDGE), f.slice(f.size - EDGE)]);
  const digest = await crypto.subtle.digest('SHA-256', await whole.arrayBuffer());
  return Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('');
}

async function takenAt(f: File): Promise<string> {
  try {
    const date: unknown = (await exifr.parse(f, ['DateTimeOriginal']))?.DateTimeOriginal;
    if (date instanceof Date && !Number.isNaN(date.getTime())) return localIso(date);
  } catch { /* нет EXIF */ }
  return localIso(new Date(f.lastModified));
}

/** Записывает фото в память рамки; если всё не помещается – сколько поместится. */
export async function saveMedia(store: Store, media: Media[]): Promise<number> {
  while (!store.dispatch({ type: 'addMedia', media }) && media.length) media = media.slice(0, Math.floor(media.length / 2));
  try { await store.saved(); return media.length; } catch { return 0; }
}

/** Пачками, чтобы обрыв питания не отменил всё копирование. */
const BATCH = 20;

export async function importFiles(files: Picked[], o: ImportOptions): Promise<ImportResult> {
  const { decode = canShow, put = putBlob } = o;
  const queue = files.filter(p => !isHidden(p.file));
  const known = new Set(o.known);
  const locate = createLocator(o.gps, o.places);
  const result: ImportResult = { media: [], hashes: [], skipped: 0, duplicates: 0, full: false };

  /** Размер самого маленького файла, которому не хватило места. */
  let tooBig = Infinity;
  let broken = false;
  let batch: Media[] = [];
  const flush = async () => {
    const fits = o.save && batch.length ? await o.save(batch) : batch.length;
    result.media.push(...batch.slice(0, fits));
    if (fits < batch.length) result.full = broken = true;
    batch = [];
  };

  for (const [i, picked] of queue.entries()) {
    const f = picked.file;
    o.onProgress?.(i, queue.length);
    if (looksLikeMedia(f) && f.size >= tooBig) continue;
    let hash: string;
    // Файл может не прочитаться: слишком большой или флешку вынули. Остальные это не останавливает.
    try {
      if (!looksLikeMedia(f) || !(await decode(f))) { result.skipped++; continue; }
      hash = await sha256(f);
      result.hashes.push(hash);
      if (known.has(hash)) { result.duplicates++; continue; }
      await put(hash, f);
    } catch (e) {
      if (e instanceof DOMException && e.name === 'QuotaExceededError') { result.full = true; tooBig = f.size; continue; }
      result.skipped++;
      continue;
    }
    known.add(hash);
    batch.push({
      id: `m-${hash.slice(0, 16)}`, kind: f.type.startsWith('video/') ? 'video' : 'photo', src: { type: 'blob', key: hash },
      takenAt: await takenAt(f), addedAt: o.now, topics: [], personIds: [], source: o.source, folder: folderOf(picked), hash, bytes: f.size,
      ...(f.type.startsWith('image/') && await locate(f)),
    });
    if (batch.length >= BATCH) await flush();
    if (broken) break;
  }
  await flush();
  o.onProgress?.(queue.length, queue.length);
  return result;
}

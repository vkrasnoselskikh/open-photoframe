import { afterEach, expect, it } from 'vitest';
import type { Media } from '../domain/types';
import { importFiles, saveMedia } from '../services/importer';
import { deleteMedia } from './deleteMedia';
import { clearBlobs, getBlob, putBlob, useBucket } from './blobs';
import { openKiosk } from './kiosk';
import type { Store } from './store';

const photo = (id: string, extra: Partial<Media> = {}): Media => ({
  id, kind: 'photo', src: { type: 'blob', key: id }, takenAt: null, addedAt: '', topics: [], personIds: [], source: 'usb', hash: id, bytes: 1, ...extra,
});
let n = 0;
let store: Store;
/** Перезапуск рамки: всё, что было только в памяти, пропало. */
const restart = async () => { store?.close(); return store = await openKiosk(); };
const start = () => { useBucket(`test-${n++}`); return restart(); };
afterEach(() => store?.close());

it('после перезапуска на месте фото, альбомы, люди и настройки', async () => {
  const s = await start();
  expect(s.kiosk).toBe(true);
  expect(s.get().world.cloud).toEqual([]);
  s.dispatch({ type: 'addMedia', media: [photo('a', { folder: 'Дача' })] });
  s.dispatch({ type: 'namePerson', id: 'm', name: 'Миша' });
  s.dispatch({ type: 'tagPerson', mediaId: 'a', personId: 'm' });
  s.dispatch({ type: 'changeSettings', from: 'frame', patch: { secondsPerPhoto: 30, personId: 'm' } });
  await s.saved();
  const { frame } = (await restart()).get();
  expect(frame).toMatchObject({ onboarded: true, media: [{ id: 'a', personIds: ['m'] }], people: [{ id: 'm', name: 'Миша' }], albums: [{ name: 'Дача', mediaIds: ['a'] }] });
  expect(frame.settings).toMatchObject({ secondsPerPhoto: 30, personId: 'm' });
});

it('в localStorage только настройки; если они испортились, фото остаются', async () => {
  const s = await start();
  s.dispatch({ type: 'addMedia', media: [photo('secret-photo')] });
  s.dispatch({ type: 'changeSettings', from: 'frame', patch: { secondsPerPhoto: 60 } });
  await s.saved();
  const keys = Object.keys(localStorage);
  expect(keys).toHaveLength(1);
  expect(localStorage.getItem(keys[0])).not.toContain('secret-photo');
  localStorage.setItem(keys[0], '{сломано');
  const { frame } = (await restart()).get();
  expect(frame.media).toHaveLength(1);
  expect(frame.settings.secondsPerPhoto).toBe(10);
});

it('бакеты не видят файлов друг друга', async () => {
  useBucket('one');
  await putBlob('k', new Blob(['x']));
  useBucket('two');
  expect(await getBlob('k')).toBeUndefined();
  await clearBlobs();
  useBucket('one');
  expect(await getBlob('k')).toBeDefined();
});

it('оборванное копирование сохраняет готовые пачки, повтор докопирует остальное', async () => {
  const s = await start();
  const files = Array.from({ length: 45 }, (_, i) => { const file = new File([`${i}`], `${i}.jpg`, { type: 'image/jpeg' }); return { file, path: file.name }; });
  let done = 0;
  const base = { source: 'usb', now: '2026-05-10T10:00:00', decode: async () => true };
  // Питание пропало на 43-м файле: дальше ничего не происходит.
  void importFiles(files, { ...base, known: new Set(), save: m => saveMedia(s, m), put: async () => { if (++done > 42) await new Promise(() => {}); } });
  await new Promise(r => setTimeout(r, 150));
  const again = await restart();
  expect(again.get().frame.media).toHaveLength(40);
  const r = await importFiles(files, { ...base, known: new Set(again.get().frame.media.map(m => m.hash)), save: m => saveMedia(again, m), put: async () => {} });
  expect(r).toMatchObject({ duplicates: 40, full: false });
  expect(r.media).toHaveLength(5);
  expect(again.get().frame.media).toHaveLength(45);
});

it('удалённое фото не возвращается после перезапуска, файл стёрт, остальные на месте', async () => {
  const s = await start();
  for (const key of ['a', 'b']) await putBlob(key, new Blob([key]));
  s.dispatch({ type: 'addMedia', media: [photo('a', { folder: 'Дача' }), photo('b', { folder: 'Дача' })] });
  await deleteMedia(s, ['a']);
  expect(await getBlob('a')).toBeUndefined();
  expect(await getBlob('b')).toBeDefined();
  const { frame } = (await restart()).get();
  expect(frame.media.map(m => m.id)).toEqual(['b']);
  expect(frame.albums).toMatchObject([{ mediaIds: ['b'] }]);
});

it('если список не записался, файл не стирается', async () => {
  const s = await start();
  await putBlob('a', new Blob(['a']));
  s.dispatch({ type: 'addMedia', media: [photo('a')] });
  await s.saved();
  await deleteMedia({ ...s, saved: () => Promise.reject(new Error('нет места')) }, ['a']);
  expect(await getBlob('a')).toBeDefined();
});

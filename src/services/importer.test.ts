import { describe, expect, it } from 'vitest';
import { importFiles } from './importer';

const file = (name: string, body = name, type = 'image/jpeg', path = name) => {
  const file = new File([body], name, { type, lastModified: new Date(2024, 4, 3, 10, 20).getTime() });
  return { file, path };
};
const base = { source: 'usb', now: '2026-05-10T10:00:00', known: new Set<string>(), decode: async () => true, put: async () => {} };

describe('importFiles', () => {
  it('пропускает документы и файлы, которые браузер не открыл', async () => {
    const r = await importFiles([file('1.jpg'), file('2.jpg'), file('3.png', '3', 'image/png'), file('план.docx', 'd', 'application/msword'), file('bad.heic', 'h', 'image/heic')],
      { ...base, decode: async f => !f.name.endsWith('.heic') });
    expect(r).toMatchObject({ skipped: 2, duplicates: 0, full: false });
    expect(r.media).toHaveLength(3);
  });
  it('скрытые служебные файлы не считает пропущенными', async () => {
    const r = await importFiles([file('1.jpg'), file('._1.jpg', 'x'), file('.DS_Store', 'x', '')], base);
    expect(r).toMatchObject({ skipped: 0 });
    expect(r.media).toHaveLength(1);
  });
  it('не копирует то, что уже есть, и повторы внутри пачки', async () => {
    const first = await importFiles([file('a.jpg', 'same'), file('b.jpg', 'same')], base);
    expect(first.media).toHaveLength(1);
    expect(first.duplicates).toBe(1);
    const again = await importFiles([file('c.jpg', 'same')], { ...base, known: new Set([first.media[0].hash]) });
    expect(again).toMatchObject({ media: [], duplicates: 1 });
  });
  it('кончилось место – скопированное остаётся', async () => {
    let n = 0;
    const put = async () => { if (++n > 2) throw new DOMException('', 'QuotaExceededError'); };
    const r = await importFiles(['1', '2', '3', '4'].map(x => file(`${x}.jpg`)), { ...base, put });
    expect(r.media).toHaveLength(2);
    expect(r.full).toBe(true);
  });
  it('берёт папку и дату файла, если даты съёмки нет', async () => {
    const { media: [m] } = await importFiles([file('1.jpg', '1', 'image/jpeg', 'Флешка/Свадьба/1.jpg')], base);
    expect(m).toMatchObject({ folder: 'Свадьба', takenAt: '2024-05-03T10:20:00', source: 'usb', kind: 'photo' });
  });
  it('видео тоже копируется', async () => {
    const { media: [m] } = await importFiles([file('1.mp4', 'v', 'video/mp4')], base);
    expect(m.kind).toBe('video');
  });
  it('файл, который не прочитался, пропускается, остальные копируются', async () => {
    const bad = file('huge.mp4', 'x', 'video/mp4');
    bad.file.arrayBuffer = async () => { throw new DOMException('', 'NotReadableError'); };
    const r = await importFiles([file('1.jpg'), bad, file('2.jpg')], base);
    expect(r).toMatchObject({ skipped: 1, full: false });
    expect(r.media).toHaveLength(2);
  });
  it('файл, который не поместился, не мешает меньшим', async () => {
    const put = async (_: string, b: Blob) => { if (b.size > 50) throw new DOMException('', 'QuotaExceededError'); };
    const r = await importFiles([file('big.mp4', 'x'.repeat(100), 'video/mp4'), file('1.jpg'), file('2.jpg')], { ...base, put });
    expect(r.full).toBe(true);
    expect(r.media).toHaveLength(2);
  });
  it('большое видео не читается в память целиком, но повтор узнаётся', async () => {
    const big = (end: string) => {
      const p = file('big.mp4', 'start', 'video/mp4');
      Object.defineProperty(p.file, 'size', { value: 3e9 });
      p.file.arrayBuffer = async () => { throw new Error('прочитан целиком'); };
      p.file.slice = ((from: number) => new Blob([from === 0 ? 'start' : end])) as File['slice'];
      return p;
    };
    const r = await importFiles([big('a'), big('a'), big('b')], base);
    expect(r).toMatchObject({ skipped: 0, duplicates: 1 });
    expect(r.media).toHaveLength(2);
  });
});

describe('где снято', () => {
  it('место берётся по координатам из фото, а список мест читается один раз и только когда нужен', async () => {
    let opened = 0;
    const places = async () => { opened++; return (lat: number) => (lat > 50 ? { place: 'Суздаль', country: 'Россия' } : null); };
    const gps = async (f: Blob) => ({ '1.jpg': [56.42, 40.45], '2.jpg': [0.5, 0.5] } as Record<string, [number, number]>)[(f as File).name] ?? null;
    const none = await importFiles([file('3.jpg')], { ...base, gps, places });
    expect(none.media[0]).toMatchObject({ located: true });
    expect(opened).toBe(0);
    const { media } = await importFiles([file('1.jpg'), file('2.jpg'), file('3.jpg')], { ...base, gps, places });
    expect(media.map(m => [m.place, m.country])).toEqual([['Суздаль', 'Россия'], [undefined, undefined], [undefined, undefined]]);
    expect(opened).toBe(1);
  });
  it('список мест не открылся – фото всё равно скопировано, а место рамка поищет позже', async () => {
    const { media } = await importFiles([file('1.jpg')], { ...base, gps: async () => [56, 40], places: async () => { throw new Error('нет файла'); } });
    expect(media).toHaveLength(1);
    expect(media[0].located).toBeUndefined();
  });
});

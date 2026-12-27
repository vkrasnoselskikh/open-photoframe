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
});

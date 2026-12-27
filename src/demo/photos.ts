import { addDays, day } from '../domain/dates';
import type { Media } from '../domain/types';
import { artKey, type SceneName, type Season } from './art';

type When = number | [yearsAgo: number, monthDay: string];
type Row = [scene: SceneName, people: string, when: When, place?: string];

const TOPICS: Partial<Record<SceneName, string[]>> = {
  sea: ['море'], dacha: ['дача'], wedding: ['свадьба'], birthday: ['день рождения'], newyear: ['Новый год'], school: ['школа'],
};
const FOLDERS: Record<SceneName, string> = {
  sea: 'Отпуск', suzdal: 'Отпуск', dacha: 'Дача', wedding: 'Праздники', birthday: 'Праздники', newyear: 'Праздники', school: 'Дети', park: 'Дети', home: 'Дети',
};

const ROWS: Row[] = [
  ['park', 'misha', 1, 'Парк Горького'], ['park', 'misha,alyona', 2, 'Парк Горького'], ['home', 'misha', 4], ['home', 'alyona,anya', 6],
  ['park', 'anya,misha,alyona', 9, 'Сокольники'], ['home', 'misha,vitya', 12], ['suzdal', 'anya,misha', 21, 'Суздаль'], ['suzdal', 'anya,misha,alyona', 21, 'Суздаль'],
  ['home', 'alyona', 28], ['park', 'alyona,vitya', 35, 'Сокольники'],
  ['school', 'misha', [1, '09-01']], ['school', 'misha,anya', [1, '09-01']], ['school', 'misha,vitya', [1, '10-05']],
  ['sea', 'misha', [1, '07-12'], 'Сочи'], ['sea', 'misha,alyona', [1, '07-14'], 'Сочи'], ['sea', 'anya,misha,alyona', [1, '07-15'], 'Сочи'],
  ['sea', 'misha', [3, '08-03'], 'Анапа'], ['sea', 'anya,misha', [3, '08-04'], 'Анапа'], ['sea', 'anya', [3, '08-06'], 'Анапа'],
  ['dacha', 'vitya', [1, '05-09'], 'Дача'], ['dacha', 'vitya,misha', [1, '06-20'], 'Дача'], ['dacha', 'misha,alyona', [1, '08-22'], 'Дача'],
  ['dacha', 'vitya,anya,misha', [2, '07-01'], 'Дача'], ['dacha', 'vitya', [2, '09-27'], 'Дача'], ['dacha', 'misha', [5, '07-19'], 'Дача'],
  ['newyear', 'misha,alyona', [1, '12-31']], ['newyear', 'vitya,misha,alyona', [2, '12-31']], ['newyear', 'misha', [3, '12-31']], ['newyear', 'anya,misha', [6, '12-31']],
  ['birthday', 'misha', [1, '03-17']], ['birthday', 'misha,alyona,anya', [1, '03-17']], ['birthday', 'alyona,vitya', [1, '11-02']], ['birthday', 'misha', [5, '03-17']],
  ['wedding', 'anya', [10, '06-18'], 'Суздаль'], ['wedding', 'anya,vitya', [10, '06-18'], 'Суздаль'], ['wedding', 'anya', [10, '06-19'], 'Суздаль'], ['wedding', '', [10, '06-18'], 'Суздаль'],
  ['home', 'anya,misha', [6, '05-20']], ['park', 'misha,vitya', [5, '10-08'], 'Сокольники'], ['suzdal', 'anya', [4, '05-02'], 'Суздаль'],
];

/** Возраст в последний год набора: по нему рисуется рост. */
const AGE_NOW: Record<string, number> = { misha: 7, alyona: 4, anya: 34, vitya: 66 };

function seasonOf(date: string): Season {
  const m = Number(date.slice(5, 7));
  return m === 12 || m < 3 ? 'winter' : m < 6 ? 'spring' : m < 9 ? 'summer' : 'autumn';
}

function build(id: string, [scene, people, , place]: Row, date: string, seed: number, now: string): Media {
  const ago = Number(now.slice(0, 4)) - Number(date.slice(0, 4));
  const ids = people ? people.split(',') : [];
  return {
    id, hash: id, kind: 'photo', source: 'google', folder: FOLDERS[scene], place, topics: TOPICS[scene] ?? [], personIds: ids,
    takenAt: `${date}T09:00:${String(seed % 60).padStart(2, '0')}`, addedAt: now, bytes: 3_200_000 + (seed * 137_911) % 2_400_000,
    src: { type: 'demo', art: artKey({ scene, seed, season: seasonOf(date), people: ids.map(p => ({ id: p, age: Math.max(1, AGE_NOW[p] - ago) })) }) },
  };
}

export function demoPhotos(now: string): Media[] {
  const today = day(now);
  return ROWS.map((row, i) => {
    const when = row[2];
    const date = typeof when === 'number' ? addDays(today, -when) : `${Number(today.slice(0, 4)) - when[0]}-${when[1]}`;
    return build(`demo-${i + 1}`, row, date, i, now);
  });
}

/** На флешке старый архив; свежее приходит из облака. */
export const demoUsb = (now: string) => demoPhotos(now).filter(m => m.takenAt! < addDays(day(now), -60)).map(m => ({ ...m, source: 'usb' }));

const FRESH: Row[] = [['park', 'misha', 0, 'Сокольники'], ['home', 'misha,alyona', 0], ['home', 'misha,anya', 0], ['park', 'misha,vitya', 0, 'Парк Горького']];

export function newDemoPhotos(now: string, n: number): Media[] {
  const key = now.replace(/\D/g, '');
  const seed = Number(key.slice(-6));
  return Array.from({ length: n }, (_, i) => ({
    ...build(`fresh-${key}-${n}-${i}`, FRESH[(seed + i) % FRESH.length], day(now), seed + i, now), takenAt: `${day(now)}T10:00:00`,
  }));
}

/** Видеопоздравление: анимированная сцена. */
export function demoVideo(now: string, scene: 'newyear' | 'birthday'): Media {
  const key = now.replace(/\D/g, '');
  return { ...build(`video-${key}`, [scene, 'anya,misha,alyona', 0], day(now), scene === 'newyear' ? 1 : 2, now), kind: 'video', folder: undefined, topics: [], bytes: 48_000_000 };
}

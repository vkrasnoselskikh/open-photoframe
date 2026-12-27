import { expect, it } from 'vitest';
import { addDays } from '../domain/dates';
import { demoPeople } from './people';
import { demoPhotos, demoUsb, newDemoPhotos } from './photos';

const now = '2026-12-27T12:00:00';
const all = demoPhotos(now);

it('40 разных фото, ни одного из будущего', () => {
  expect(all).toHaveLength(40);
  expect(new Set(all.map(p => p.id)).size).toBe(40);
  expect(new Set(all.map(p => p.hash)).size).toBe(40);
  expect(all.every(p => p.takenAt! <= now)).toBe(true);
});
it.each(['свадьба', 'день рождения', 'Новый год', 'море', 'дача', 'школа'])('тема «%s» – не меньше трёх', topic =>
  expect(all.filter(p => p.topics.includes(topic)).length).toBeGreaterThanOrEqual(3));
it('Миша часто и недавно', () => {
  const misha = all.filter(p => p.personIds.includes('misha'));
  expect(misha.length).toBeGreaterThanOrEqual(8);
  expect(misha.some(p => p.takenAt!.slice(0, 10) >= addDays('2026-12-27', -14))).toBe(true);
});
it('на фото только известные люди', () => {
  const known = demoPeople.map(p => p.id);
  expect(all.flatMap(p => p.personIds).every(id => known.includes(id))).toBe(true);
});
it('на демо-флешке часть набора, новые фото каждый раз разные', () => {
  expect(demoUsb(now).length).toBeGreaterThan(10);
  expect(demoUsb(now).length).toBeLessThan(40);
  expect(newDemoPhotos(now, 1)[0].hash).not.toBe(newDemoPhotos(now, 2)[0].hash);
});

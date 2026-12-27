import { expect, it } from 'vitest';
import { demoPhotos } from '../demo/photos';
import { initialState, reducer } from '../domain/reducer';
import { applyFilter } from '../domain/search';
import { queryContext } from '../domain/selectors';
import { understand } from './model';

const NOW = '2026-12-27T12:00:00';
let s = reducer(initialState(NOW), { type: 'addMedia', media: demoPhotos(NOW) });
s = reducer(s, { type: 'namePerson', id: 'misha', name: 'Миша' });
const ctx = queryContext(s.frame, NOW);
const find = (q: string) => { const f = understand(q, ctx, s.frame.media); return f ? applyFilter(s.frame.media, ctx.albums, f) : []; };

it('«где мы купались» → море', () => { const r = find('где мы купались'); expect(r.length).toBeGreaterThan(0); expect(r.every(m => m.topics.includes('море'))).toBe(true); });
it('«как мы гуляли на огороде» → дача', () => expect(find('огород у дедушки').every(m => m.topics.includes('дача'))).toBe(true));
it('«когда Миша был маленький» → первые два года его фото', () => {
  const r = find('когда Миша был маленький');
  expect(r.length).toBeGreaterThan(0);
  expect(r.every(m => m.personIds.includes('misha') && m.takenAt! < '2022-06-01')).toBe(true);
});
it('знакомое простому поиску не портит', () => expect(find('собери нашу свадьбу').every(m => m.topics.includes('свадьба'))).toBe(true));
it('совсем непонятное – null', () => expect(understand('абракадабра', ctx, s.frame.media)).toBeNull());

import { describe, expect, it } from 'vitest';
import { parseQuery, type QueryContext } from './query-ru';
import { applyFilter, suggestQueries } from './search';
import type { Media } from './types';

const ctx: QueryContext = {
  people: [{ id: 'misha', name: 'Миша' }, { id: 'alyona', name: 'Алёна' }, { id: 'anya', name: 'Аня' }, { id: 'vitya', name: 'Дедушка Витя' }, { id: 'x', name: null }],
  places: ['Сочи', 'Суздаль'], topics: ['свадьба', 'день рождения', 'море', 'дача'],
  albums: [{ id: 'al', name: 'Поход', mediaIds: ['p2'], origin: 'folder' }], now: '2026-05-10T10:00:00',
};
const parse = (q: string) => parseQuery(q, ctx);
const m = (id: string, extra: Partial<Media> = {}): Media => ({
  id, kind: 'photo', src: { type: 'demo', art: id }, takenAt: null, addedAt: '2026-05-01T00:00:00', topics: [], personIds: [], source: 'usb', hash: id, bytes: 1, ...extra,
});

describe('люди', () => {
  it.each(['покажи МИШУ', 'с Мишей', 'Мишины фото', 'фото миши'])('%s → Миша', q => expect(parse(q)!.personIds).toEqual(['misha']));
  it.each(['Алена', 'алёну'])('ё и е равны: %s', q => expect(parse(q)!.personIds).toEqual(['alyona']));
  it('короткое имя: Ани, Аню', () => { expect(parse('фото Ани')!.personIds).toEqual(['anya']); expect(parse('про Аню')!.personIds).toEqual(['anya']); });
  it('составное имя находится по любому слову', () => { expect(parse('дедушку')!.personIds).toEqual(['vitya']); expect(parse('с Витей')!.personIds).toEqual(['vitya']); });
  it.each(['мир', 'анализ', 'мишень'])('%s – не человек', q => expect(parse(q)?.personIds ?? []).toEqual([]));
});

describe('время', () => {
  it('прошлым летом', () => expect(parse('Миша прошлым летом')).toMatchObject({ personIds: ['misha'], from: '2025-06-01', to: '2025-08-31' }));
  it('прошлой зимой переходит через год', () => expect(parse('прошлой зимой')).toMatchObject({ from: '2025-12-01', to: '2026-02-28' }));
  it('год', () => expect(parse('в 2024 году')).toMatchObject({ from: '2024-01-01', to: '2024-12-31' }));
  it('летом 2024', () => expect(parse('лето 2024')).toMatchObject({ from: '2024-06-01', to: '2024-08-31' }));
  it('просто летом – любое лето', () => expect(parse('летом')).toMatchObject({ yearly: { from: '06-01', to: '08-31' } }));
  it('в мае', () => expect(parse('в мае')).toMatchObject({ yearly: { from: '05-01', to: '05-31' } }));
  it('на Новый год – любой год', () => expect(parse('на новый год')).toMatchObject({ yearly: { from: '12-30', to: '01-08' } }));
  it('новые фото – это не Новый год', () => expect(parse('новые фото')?.yearly).toBeUndefined());
});

describe('темы, места, альбомы', () => {
  it('собери нашу свадьбу', () => expect(parse('собери нашу свадьбу')!.topics).toEqual(['свадьба']));
  it('дни рождения', () => expect(parse('дни рождения')!.topics).toEqual(['день рождения']));
  it('в Суздале', () => expect(parse('в Суздале')!.places).toEqual(['Суздаль']));
  it('поход', () => expect(parse('из похода')!.albumIds).toEqual(['al']));
  it('непонятная фраза', () => expect(parse('абракадабра')).toBeNull());
});

describe('applyFilter', () => {
  const media = [
    m('p1', { takenAt: '2025-07-01T10:00:00', personIds: ['misha'], topics: ['море'] }),
    m('p2', { takenAt: '2024-01-03T10:00:00', personIds: ['misha'] }),
    m('p3', { takenAt: '2023-12-31T10:00:00' }), m('p4', { personIds: ['anya'] }),
  ];
  const find = (q: string) => applyFilter(media, ctx.albums, parse(q)!).map(x => x.id);
  it('условия разных видов сужают', () => expect(find('Миша летом')).toEqual(['p1']));
  it('люди складываются', () => expect(find('Миша и Аня')).toEqual(['p1', 'p2', 'p4']));
  it('интервал через границу года', () => expect(find('новый год')).toEqual(['p2', 'p3']));
  it('фото без даты не попадает в поиск по времени', () => expect(find('в 2025 году')).toEqual(['p1']));
  it('тема и альбом вместе не дают – берём любое из них', () => expect(find('море и поход')).toEqual(['p1', 'p2']));
  it('подсказки: ровно три, каждая что-то находит', () => {
    const s = suggestQueries(ctx, media);
    expect(new Set(s).size).toBe(3);
    s.forEach(q => expect(find(q).length).toBeGreaterThan(0));
  });
});

describe('имена, у которых меняется основа', () => {
  const named = (name: string, q: string) => parseQuery(q, { ...ctx, people: [{ id: 'p', name }] })?.personIds ?? [];
  it.each([['Юрий', 'фото Юрия'], ['Юрий', 'с Юрием'], ['Дмитрий', 'с Дмитрием'], ['Павел', 'с Павлом'], ['Лев', 'фото Льва'], ['Отец', 'с отцом'], ['Дочка', 'фото дочек'],
    ['Игорёк', 'с Игорьком'], ['Дочь', 'с дочерью'], ['Мать', 'фото матери']])('%s: «%s»', (name, q) => expect(named(name, q)).toEqual(['p']));
  it.each([['Олег', 'фото Ольги'], ['Марина', 'фото Марка'], ['Лев', 'левый берег']])('%s – не «%s»', (name, q) => expect(named(name, q)).toEqual([]));
});

it('«этой зимой» в декабре – текущая зима, в мае – прошедшая', () => {
  expect(parseQuery('этой зимой', { ...ctx, now: '2026-12-27T10:00:00' })).toMatchObject({ from: '2026-12-01', to: '2027-02-28' });
  expect(parse('этой зимой')).toMatchObject({ from: '2025-12-01', to: '2026-02-28' });
});

describe('альбом, сохранённый из запроса', () => {
  const album = { id: 's', name: 'Миша', asked: 'Миша', mediaIds: ['old'], origin: 'ask' as const };
  const media = [m('old', { personIds: ['misha'] }), m('new', { personIds: ['misha'] })];
  const find = (a: typeof album, q: string) => { const c = { ...ctx, albums: [a] }; return applyFilter(media, c.albums, parseQuery(q, c)!).map(x => x.id).sort(); };
  it('не прячет новые фото по тому же запросу', () => expect(find(album, 'покажи Мишу')).toEqual(['new', 'old']));
  it('под своим именем находится как альбом', () => expect(find({ ...album, name: 'Лучшее' }, 'лучшее')).toEqual(['old']));
});

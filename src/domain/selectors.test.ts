import { describe, expect, it } from 'vitest';
import { initialState } from './reducer';
import { relativeDay, showPlaylist, storage, visibleGreeting, visibleVideos } from './selectors';
import type { FrameState, Media } from './types';

const m = (id: string, extra: Partial<Media> = {}): Media => ({
  id, kind: 'photo', src: { type: 'demo', art: id }, takenAt: null, addedAt: '2026-05-01T00:00:00', topics: [], personIds: [], source: 'usb', hash: id, bytes: 1, ...extra,
});
const frame = (patch: Partial<FrameState>): FrameState => ({ ...initialState('2026-05-10T10:00:00').frame, ...patch });
const settings = frame({}).settings;

describe('showPlaylist', () => {
  const media = [
    m('old', { takenAt: '2020-01-01T10:00:00', personIds: ['misha'] }), m('nodate'),
    m('new', { takenAt: '2026-05-01T10:00:00', personIds: ['misha'] }), m('other', { takenAt: '2024-01-01T10:00:00' }),
    m('clip', { kind: 'video', takenAt: '2026-05-02T10:00:00' }),
  ];
  const ids = (f: FrameState) => showPlaylist(f).map(x => x.id);
  it('новые первыми, без даты в конце, видео не попадает в показ', () => expect(ids(frame({ media }))).toEqual(['new', 'other', 'old', 'nodate']));
  it('только выбранный человек', () => expect(ids(frame({ media, settings: { ...settings, personId: 'misha' } }))).toEqual(['new', 'old']));
  it('у человека нет фото – показываем все', () => expect(ids(frame({ media, settings: { ...settings, personId: 'anya' } }))).toHaveLength(4));
});

describe('поздравления', () => {
  const f = frame({
    media: [m('v', { kind: 'video' }), m('w', { kind: 'video' })],
    greetings: [{ id: 'g', mediaId: 'v', from: 'Аня', showOn: '2026-12-31', status: 'new' }],
  });
  it('до назначенного дня скрыты везде', () => {
    expect(visibleGreeting(f, '2026-12-30T23:00:00')).toBeNull();
    expect(visibleVideos(f, '2026-12-30T23:00:00').map(x => x.id)).toEqual(['w']);
  });
  it('в назначенный день появляются', () => {
    expect(visibleGreeting(f, '2026-12-31T00:01:00')?.id).toBe('g');
    expect(visibleVideos(f, '2026-12-31T00:01:00')).toHaveLength(2);
  });
  it('отложенное второй раз само не появляется', () => {
    expect(visibleGreeting({ ...f, greetings: [{ ...f.greetings[0], status: 'later' }] }, '2027-01-01T10:00:00')).toBeNull();
  });
});

it('предупреждает, когда свободно меньше 10%', () => {
  expect(storage(frame({ media: [m('a', { bytes: 91 })], capacityBytes: 100 }))).toEqual({ used: 91, free: 9, low: true });
  expect(storage(frame({ media: [m('a', { bytes: 90 })], capacityBytes: 100 })).low).toBe(false);
});

it.each([
  ['2026-05-10T01:00:00', 'сегодня'], ['2026-05-09T23:59:00', 'вчера'], ['2026-04-05T10:00:00', '5 апреля'], ['2024-12-05T10:00:00', '5 декабря 2024'],
])('%s → %s', (iso, text) => expect(relativeDay(iso, '2026-05-10T10:00:00')).toBe(text));

import { act } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import type { Media } from '../domain/types';
import { renderApp } from '../test/render';
import { locateOld } from './locate';

const photo = (id: string, more: Partial<Media> = {}): Media => ({ id, kind: 'photo', src: { type: 'blob', key: id }, takenAt: null, addedAt: '', topics: [], personIds: [], source: 'usb', hash: id, bytes: 1, ...more });

it('фото, скопированным раньше, рамка находит место сама и второй раз их не читает', async () => {
  const app = renderApp(null, { kiosk: true });
  act(() => { app.dispatch({ type: 'addMedia', media: [photo('a'), photo('b'), photo('c', { located: true }), photo('v', { kind: 'video' }), photo('пропал')] }); });
  const read = vi.fn(async (key: string) => (key === 'пропал' ? undefined : new Blob([key])));
  const o = { read, gps: async (f: Blob) => ((await f.text()) === 'a' ? [36.6, 30.56] as [number, number] : null), places: async () => () => ({ place: 'Кемер', country: 'Турция' }) };
  await act(() => locateOld(app, o));
  const by = (id: string) => app.get().frame.media.find(m => m.id === id)!;
  expect(by('a')).toMatchObject({ place: 'Кемер', country: 'Турция', located: true });
  expect(by('b')).toMatchObject({ located: true });
  expect(by('b').place).toBeUndefined();
  expect(by('пропал').located).toBeUndefined();
  expect(read.mock.calls.map(c => c[0])).toEqual(['a', 'b', 'пропал']);
  read.mockClear();
  await act(() => locateOld(app, o));
  expect(read.mock.calls.map(c => c[0])).toEqual(['пропал']);
});

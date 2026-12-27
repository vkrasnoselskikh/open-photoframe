import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { testServer } from '../../server/testing';
import { initialState } from '../domain/reducer';
import { createStore, type Store } from '../store/store';
import { createLink, type Link } from './link';

let server: ReturnType<typeof testServer>, store: Store, link: Link, n = 0;
const files = new Map<string, Blob>();
let room = Infinity;
const make = () => createLink({ server: location.origin, store, fetch: server.frame, decode: async () => true,
  put: async (key, blob) => { if (files.size >= room) throw new DOMException('', 'QuotaExceededError'); files.set(key, blob); } });

beforeEach(() => {
  server = testServer();
  files.clear(); room = Infinity;
  store = createStore(`link-${n++}`, { initial: initialState(), save: async () => {} });
  link = make();
  server.google.picks = ['a', 'b', 'c'].map((id, i) => ({ id, type: 'PHOTO', createTime: `2024-07-0${i + 1}T10:00:00Z`, filename: `${id}.jpg`, bytes: new TextEncoder().encode(`фото ${id}`) }));
});
afterEach(() => { link.close(); store.close(); vi.restoreAllMocks(); });

/** Привязать и отметить снимки. */
const bind = async () => {
  await server.login(); await server.allowPhotos();
  await link.askCode();
  return (await server.post('/api/frames', { code: link.get().code!.code, name: 'Рамка бабушки' })).id;
};
const choose = async (id: string) => { await server.post(`/api/frames/${id}/pick`); server.google.finish(); };
const media = () => store.get().frame.media;

describe('связь рамки с сервером', () => {
  it('пока рамку не привязывали, она к серверу не обращается', async () => {
    const spy = vi.spyOn(server, 'frame');
    link.close(); link = make();
    await link.sync();
    expect(spy).not.toHaveBeenCalled();
  });
  it('берёт код, узнаёт о привязке и помнит её после перезапуска', async () => {
    await bind();
    expect(link.get().bound).toBeNull();
    await link.sync();
    expect(link.get()).toMatchObject({ code: null, bound: { name: 'Рамка бабушки', owner: 'Аня' } });
    link.close(); link = make();
    expect(link.get().bound).toEqual({ name: 'Рамка бабушки', owner: 'Аня' });
  });
  it('действующий код не меняет, истёкший меняет', async () => {
    await link.askCode();
    const { code } = link.get();
    await link.askCode();
    expect(link.get().code).toEqual(code);
    vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 11 * 60_000);
    await link.askCode();
    expect(link.get().code).not.toEqual(code);
  });
  it('скачивает отмеченное к себе с датой съёмки, второй раз не качает', async () => {
    const id = await bind();
    await choose(id);
    await link.sync();
    expect(media().map(m => [m.source, new Date(m.takenAt!).getTime()]).sort()).toEqual([1, 2, 3].map(d => ['google', Date.parse(`2024-07-0${d}T10:00:00Z`)]));
    expect(files.size).toBe(3);
    expect(link.get()).toMatchObject({ left: 0, problem: null });
    expect(link.get().lastSyncAt).not.toBeNull();
    const downloads = () => server.google.calls.filter(c => c.includes('googleusercontent')).length;
    const before = downloads();
    await link.sync();
    expect(downloads()).toBe(before);
  });
  it('связь пропала посреди скачивания: готовое остаётся, остальное докачивается потом', async () => {
    const id = await bind();
    await choose(id);
    const stop = store.subscribe(() => { if (media().length === 1) server.setOnline(false); });
    await link.sync();
    stop();
    expect(media()).toHaveLength(1);
    expect(link.get().problem).toBe('offline');
    server.setOnline(true);
    await link.sync();
    expect(media()).toHaveLength(3);
    expect(link.get().problem).toBeNull();
  });
  it('место кончилось: говорит об этом и докачивает, когда место появится', async () => {
    const id = await bind();
    await choose(id);
    room = 2;
    await link.sync();
    expect(media()).toHaveLength(2);
    expect(link.get()).toMatchObject({ problem: 'full', left: 1 });
    room = Infinity;
    await link.sync();
    expect(media()).toHaveLength(3);
  });
  it('удалённое на рамке возвращается, только если его отметили снова', async () => {
    const id = await bind();
    await choose(id); await link.sync();
    store.dispatch({ type: 'deleteMedia', ids: [media()[0].id] });
    await link.sync();
    expect(media()).toHaveLength(2);
    await choose(id); await link.sync();
    expect(media()).toHaveLength(3);
  });
  it('отвязали в кабинете: фото остаются, рамка снова просит код', async () => {
    const id = await bind();
    await choose(id); await link.sync();
    await server.remove(`/api/frames/${id}`);
    await link.sync();
    expect(link.get().bound).toBeNull();
    expect(media()).toHaveLength(3);
    await link.askCode();
    expect(link.get().code).not.toBeNull();
  });
  it('отвязка на рамке; без связи не притворяется, что отвязала', async () => {
    await bind(); await link.sync();
    server.setOnline(false);
    expect(await link.unbind()).toBe(false);
    expect(link.get().bound).not.toBeNull();
    server.setOnline(true);
    expect(await link.unbind()).toBe(true);
    expect(link.get().bound).toBeNull();
  });
});

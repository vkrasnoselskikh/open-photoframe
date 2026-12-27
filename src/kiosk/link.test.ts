import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { testServer } from '../../server/testing';
import { initialState } from '../domain/reducer';
import { createStore, type Store } from '../store/store';
import { createLink, type Link } from './link';

let server: ReturnType<typeof testServer>, store: Store, link: Link, n = 0;
const files = new Map<string, Blob>();
let room = Infinity;
const make = () => createLink({ server: location.origin, store, fetch: server.frame, decode: async () => true, preview: async () => new Blob(['превью'], { type: 'image/jpeg' }),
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

describe('альбомы и превью', () => {
  const shelf = async (id: string) => await (await server.cabinet(`/api/frames/${id}/library`)).json() as { shared: boolean; media: { id: string; place: string | null; preview: boolean }[]; albums: { id: string; name: string; mediaIds: string[] }[] };
  const save = (name: string, mediaIds: string[], id = 'hand-1') => store.dispatch({ type: 'saveAlbum', album: { id, name, mediaIds, origin: 'hand' } });
  const album = () => store.get().frame.albums.find(a => a.id === 'hand-1');
  const ready = async () => { const id = await bind(); await choose(id); await link.sync(); return id; };
  const later = () => { const at = Date.now() + 5_000; vi.spyOn(Date, 'now').mockReturnValue(at); };

  it('кабинет видит фото и альбомы рамки, дополненные данные досылаются', async () => {
    const id = await ready();
    save('Дача', media().slice(0, 2).map(m => m.id));
    await link.sync();
    expect(await shelf(id)).toMatchObject({ shared: true, albums: [{ name: 'Дача', mediaIds: media().slice(0, 2).map(m => m.id) }] });
    expect((await shelf(id)).media.map(m => m.preview)).toEqual([true, true, true]);
    store.dispatch({ type: 'locate', found: { [media()[0].id]: { place: 'Кемер', country: 'Турция', located: true } } });
    store.dispatch({ type: 'deleteMedia', ids: [media()[2].id] });
    await link.sync();
    expect((await shelf(id)).media.map(m => m.place).sort()).toEqual([null, 'Кемер']);
  });
  it('без изменений лишнего не шлёт, даже после перезапуска', async () => {
    await ready(); save('Дача', [media()[0].id]); await link.sync();
    const spy = vi.spyOn(server, 'frame');
    link.close(); link = make(); await link.sync();
    const sent = () => spy.mock.calls.filter(([url, init]) => /library\/m-/.test(String(url)) || (/albums/.test(String(url)) && (JSON.parse(init!.body as string) as { albums: unknown[] }).albums.length));
    expect(sent()).toEqual([]);
  });
  it('правки из кабинета приходят на рамку и не отсылаются обратно', async () => {
    const id = await ready();
    const [a, b, c] = media().map(m => m.id);
    save('Дача', [a, b]); await link.sync(); later();
    await server.post(`/api/frames/${id}/albums/hand-1`, { name: 'Лето', add: [c], cover: c, order: [c, a, b] });
    await link.sync();
    expect(album()).toMatchObject({ name: 'Лето', mediaIds: [c, a, b], cover: c, ordered: true });
    await server.remove(`/api/frames/${id}/albums/hand-1`);
    await link.sync();
    expect(album()).toBeUndefined();
    await link.sync();
    expect((await shelf(id)).albums).toEqual([]);
  });
  it('альбом, удалённый на рамке, исчезает из кабинета', async () => {
    const id = await ready();
    save('Дача', [media()[0].id]); await link.sync(); later();
    save('Дача', []);
    await link.sync();
    expect((await shelf(id)).albums).toEqual([]);
  });
  it('пустой альбом из кабинета рамке не показывается и не пропадает; снимки из Google попадают в него', async () => {
    const id = await bind(); await link.sync();
    await server.post(`/api/frames/${id}/albums/hand-1`, { name: 'Кемер' });
    await link.sync(); await link.sync();
    expect(album()).toBeUndefined();
    expect((await shelf(id)).albums).toHaveLength(1);
    await server.post(`/api/frames/${id}/pick`, { album: 'hand-1' }); server.google.finish();
    await link.sync();
    expect(album()).toMatchObject({ name: 'Кемер', mediaIds: media().map(m => m.id) });
  });
  it('показ в кабинете выключается: сервер стирает превью, на рамке всё остаётся', async () => {
    const id = await ready();
    save('Дача', [media()[0].id]); await link.sync();
    server.setOnline(false);
    link.setShare(false); await link.sync();
    link.close(); link = make();
    expect(link.get().share).toBe(false);
    server.setOnline(true); await link.sync();
    expect(await shelf(id)).toMatchObject({ shared: false, media: [], albums: [] });
    expect(album()).toBeDefined();
    link.setShare(true); await link.sync(); await link.sync();
    expect(await shelf(id)).toMatchObject({ shared: true, albums: [{ name: 'Дача' }] });
    expect((await shelf(id)).media).toHaveLength(3);
  });
  it('превью не получилось: снимок всё равно виден в кабинете', async () => {
    link.close();
    link = createLink({ server: location.origin, store, fetch: server.frame, decode: async () => true, put: async () => {}, preview: async () => { throw new Error('не открылось'); } });
    const id = await ready();
    expect((await shelf(id)).media.map(m => m.preview)).toEqual([false, false, false]);
  });
});

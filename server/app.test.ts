// @vitest-environment node
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp, type App } from './app.ts';
import { openDb, type Db } from './db.ts';
import { fakeGoogle, type FakeGoogle } from './fake-google.ts';

const URL_ = 'https://frame.example';
const config = { publicUrl: URL_, clientId: 'client', clientSecret: 'secret', secretKey: 'длинный секрет для проверки', frameOrigins: ['https://pages.example'] };
let app: App, db: Db, google: FakeGoogle, now: number;

beforeEach(() => {
  now = Date.parse('2026-12-27T12:00:00Z');
  google = fakeGoogle();
  db = openDb(':memory:');
  app = createApp({ ...config, db, fetch: google.fetch, now: () => now });
  google.picks = ['a', 'b', 'c'].map((id, i) => ({ id, type: i === 2 ? 'VIDEO' : 'PHOTO', createTime: `2024-07-0${i + 1}T10:00:00Z`, filename: `${id}.heic`, bytes: new TextEncoder().encode(`фото ${id}`) }));
});

/** Браузер человека: помнит куки. */
class Browser {
  jar = new Map<string, string>();
  async go(path: string, init: RequestInit = {}) {
    const headers = new Headers(init.headers);
    if (this.jar.size) headers.set('cookie', [...this.jar].map(([k, v]) => `${k}=${v}`).join('; '));
    if (init.method && init.method !== 'GET' && !headers.has('origin')) headers.set('origin', URL_);
    const r = await app(new Request(new URL(path, URL_), { ...init, headers }));
    for (const c of r.headers.getSetCookie()) { const [k, v] = c.split(';')[0].split('='); if (/max-age=0/i.test(c)) this.jar.delete(k); else this.jar.set(k, v); }
    return r;
  }
  post(path: string, body: unknown = {}) { return this.go(path, { method: 'POST', body: JSON.stringify(body) }); }
  async consent(photos = false) {
    const to = new URL((await this.go(`/auth/google${photos ? '?photos=1' : ''}`)).headers.get('location')!);
    const back = await this.go(`/auth/google/callback?code=1&state=${to.searchParams.get('state')}`);
    return { to, back };
  }
}
const frameCall = (token: string, path: string, method = 'GET') => app(new Request(new URL(path, URL_), { method, headers: { authorization: `Bearer ${token}` } }));
const register = async () => (await (await app(new Request(`${URL_}/api/frame`, { method: 'POST' }))).json()) as { token: string; code: string; expiresAt: string };
const connected = async () => {
  const me = new Browser();
  await me.consent(); await me.consent(true);
  const frame = await register();
  const { id } = await (await me.post('/api/frames', { code: frame.code, name: 'Рамка бабушки' })).json() as { id: string };
  return { me, frame, id };
};
const items = async (token: string) => (await (await frameCall(token, '/api/frame/items')).json() as { items: { id: string; kind: string; name: string; takenAt: string }[] }).items;

describe('вход', () => {
  it('сначала просит только имя, доступ к фото – отдельным согласием', async () => {
    const me = new Browser();
    expect((await me.go('/api/me')).status).toBe(401);
    const { to, back } = await me.consent();
    expect(to.searchParams.get('scope')).toBe('openid profile');
    expect(to.searchParams.get('code_challenge_method')).toBe('S256');
    expect(to.searchParams.get('redirect_uri')).toBe(`${URL_}/auth/google/callback`);
    expect(back.headers.get('location')).toBe('/cabinet');
    expect(await (await me.go('/api/me')).json()).toEqual({ name: 'Аня', photos: false });
    const again = await me.consent(true);
    expect(again.to.searchParams.get('scope')).toContain('photospicker.mediaitems.readonly');
    expect(await (await me.go('/api/me')).json()).toEqual({ name: 'Аня', photos: true });
  });
  it('чужой или повторный ответ Google не принимает', async () => {
    const me = new Browser();
    const to = new URL((await me.go('/auth/google')).headers.get('location')!);
    expect((await new Browser().go(`/auth/google/callback?code=1&state=${to.searchParams.get('state')}`)).headers.get('location')).toBe('/cabinet?problem=login');
    expect((await me.go('/auth/google/callback?code=1&state=другой')).headers.get('location')).toBe('/cabinet?problem=login');
    expect((await me.go('/api/me')).status).toBe(401);
  });
  it('если галочку доступа к фото сняли, доступ не считается полученным', async () => {
    google.scope = 'openid profile';
    const me = new Browser();
    await me.consent();
    expect((await me.consent(true)).back.headers.get('location')).toBe('/cabinet?problem=consent');
    expect(await (await me.go('/api/me')).json()).toMatchObject({ photos: false });
  });
  it('ключи в базе не лежат открыто, выход закрывает сессию', async () => {
    const { me, frame } = await connected();
    const dump = JSON.stringify(['users', 'sessions', 'frames'].map(x => db.prepare(`SELECT * FROM ${x}`).all()));
    for (const secret of ['refresh-secret', frame.token, me.jar.get('session')!]) expect(dump).not.toContain(secret);
    const jar = new Map(me.jar);
    await me.post('/auth/logout');
    me.jar = jar;
    expect((await me.go('/api/me')).status).toBe(401);
  });
  it('с чужого сайта от имени человека ничего не сделать', async () => {
    const { me, id } = await connected();
    expect((await me.go(`/api/frames/${id}`, { method: 'DELETE', headers: { origin: 'https://evil.example' } })).status).toBe(403);
    expect((await (await me.go('/api/frames')).json() as { frames: unknown[] }).frames).toHaveLength(1);
  });
});

describe('рамка', () => {
  it('код привязывает один раз и живёт 10 минут', async () => {
    const me = new Browser();
    await me.consent();
    const frame = await register();
    expect(frame.code).toMatch(/^\d{6}$/);
    expect(await (await frameCall(frame.token, '/api/frame')).json()).toMatchObject({ bound: false });
    now += 11 * 60_000;
    expect((await me.post('/api/frames', { code: frame.code })).status).toBe(404);
    const { code } = await (await frameCall(frame.token, '/api/frame/code', 'POST')).json() as { code: string };
    expect((await me.post('/api/frames', { code, name: 'Дедушкина' })).status).toBe(200);
    expect(await (await frameCall(frame.token, '/api/frame')).json()).toMatchObject({ bound: true, name: 'Дедушкина', owner: 'Аня' });
    expect((await me.post('/api/frames', { code })).status).toBe(404);
  });
  it('код не подобрать перебором', async () => {
    const me = new Browser();
    await me.consent();
    const frame = await register();
    for (let i = 0; i < 10; i++) await me.post('/api/frames', { code: 'нет' });
    expect((await me.post('/api/frames', { code: frame.code })).status).toBe(429);
    now += 11 * 60_000;
    const { code } = await (await frameCall(frame.token, '/api/frame/code', 'POST')).json() as { code: string };
    expect((await me.post('/api/frames', { code })).status).toBe(200);
  });
  it('отвязанная рамка больше ничего не получает', async () => {
    const { me, frame, id } = await connected();
    expect((await me.go(`/api/frames/${id}`, { method: 'DELETE' })).status).toBe(200);
    expect((await frameCall(frame.token, '/api/frame')).status).toBe(401);
    expect((await frameCall(frame.token, '/api/frame/items')).status).toBe(401);
  });
  it('рамка может отвязаться сама', async () => {
    const { me, frame } = await connected();
    expect((await frameCall(frame.token, '/api/frame', 'DELETE')).status).toBe(200);
    expect((await (await me.go('/api/frames')).json() as { frames: unknown[] }).frames).toEqual([]);
  });
  it('с разрешённого адреса рамка может обращаться, с другого – нет', async () => {
    const ask = (origin: string) => app(new Request(`${URL_}/api/frame`, { method: 'OPTIONS', headers: { origin } }));
    expect((await ask('https://pages.example')).headers.get('access-control-allow-origin')).toBe('https://pages.example');
    expect((await ask('https://evil.example')).headers.get('access-control-allow-origin')).toBeNull();
  });
});

describe('Google Фото', () => {
  const choose = async (c: Awaited<ReturnType<typeof connected>>) => await (await c.me.post(`/api/frames/${c.id}/pick`)).json() as { id: string; pickerUri: string };

  it('отмеченное попадает на рамку: дата, размер под экран, видео целиком; потом сеанс закрывается', async () => {
    const c = await connected();
    const pick = await choose(c);
    expect(pick.pickerUri).toContain('photos.google.com');
    expect(await items(c.frame.token)).toEqual([]);
    google.finish();
    expect(await (await c.me.go(`/api/picks/${pick.id}`)).json()).toEqual({ state: 'ready', total: 3, left: 3 });
    const list = await items(c.frame.token);
    expect(list.map(({ id: _, ...x }) => x)).toEqual([
      { kind: 'photo', name: 'a.heic', takenAt: '2024-07-01T10:00:00Z' }, { kind: 'photo', name: 'b.heic', takenAt: '2024-07-02T10:00:00Z' }, { kind: 'video', name: 'c.heic', takenAt: '2024-07-03T10:00:00Z' },
    ]);
    const file = await frameCall(c.frame.token, `/api/frame/items/${list[0].id}/file`);
    expect(file.headers.get('content-type')).toBe('image/jpeg');
    expect(await file.text()).toBe('фото a');
    await (await frameCall(c.frame.token, `/api/frame/items/${list[2].id}/file`)).text();
    expect(google.calls).toContain('GET lh3.googleusercontent.com/a=w2560-h2560');
    expect(google.calls).toContain('GET lh3.googleusercontent.com/c=dv');
    for (const [i, x] of list.entries()) {
      expect(google.sessions.size).toBe(1);
      await frameCall(c.frame.token, `/api/frame/items/${x.id}`, 'DELETE');
      expect(await (await c.me.go(`/api/picks/${pick.id}`)).json()).toMatchObject({ left: 2 - i });
    }
    expect(google.sessions.size).toBe(0);
    expect(await items(c.frame.token)).toEqual([]);
    expect(await (await c.me.go('/api/frames')).json()).toMatchObject({ frames: [{ name: 'Рамка бабушки', pick: { state: 'done', total: 3, left: 0 } }] });
  });
  it('кабинет закрыли сразу после выбора: рамка всё равно получает фото', async () => {
    const c = await connected();
    await choose(c);
    google.finish();
    expect(await items(c.frame.token)).toHaveLength(3);
  });
  it('ссылки Google живут час: через час сервер берёт новые', async () => {
    const c = await connected();
    await choose(c); google.finish();
    const [first] = await items(c.frame.token);
    const lists = () => google.calls.filter(x => x.includes('/v1/mediaItems')).length;
    const file = () => frameCall(c.frame.token, `/api/frame/items/${first.id}/file`);
    await file();
    const before = lists();
    await file();
    expect(lists()).toBe(before);
    now += 61 * 60_000;
    expect((await file()).status).toBe(200);
    expect(lists()).toBeGreaterThan(before);
  });
  it('чужая рамка файл не получит, чужой выбор не виден', async () => {
    const c = await connected();
    const pick = await choose(c); google.finish();
    const [first] = await items(c.frame.token);
    google.user = { sub: 'g-2', name: 'Чужой' };
    const other = await connected();
    expect((await frameCall(other.frame.token, `/api/frame/items/${first.id}/file`)).status).toBe(404);
    expect((await frameCall(other.frame.token, `/api/frame/items/${first.id}`, 'DELETE')).status).toBe(404);
    expect((await other.me.go(`/api/picks/${pick.id}`)).status).toBe(404);
    expect((await other.me.post(`/api/frames/${c.id}/pick`)).status).toBe(404);
  });
  it('сеанс истёк: рамка не застревает, кабинет предлагает выбрать заново', async () => {
    const c = await connected();
    const pick = await choose(c); google.finish();
    const [first] = await items(c.frame.token);
    google.expire(); now += 61 * 60_000;
    expect((await frameCall(c.frame.token, `/api/frame/items/${first.id}/file`)).status).toBe(410);
    expect(await items(c.frame.token)).toEqual([]);
    expect(await (await c.me.go(`/api/picks/${pick.id}`)).json()).toMatchObject({ state: 'expired', total: 3, left: 3 });
  });
  it('доступ отозвали: кабинет просит подключить снова', async () => {
    const c = await connected();
    google.revoke(); now += 2 * 3600_000;
    expect((await c.me.post(`/api/frames/${c.id}/pick`)).status).toBe(409);
    expect(await (await c.me.go('/api/me')).json()).toMatchObject({ photos: false });
  });
  it('без доступа к фото выбирать нечего', async () => {
    const me = new Browser();
    await me.consent();
    const frame = await register();
    const { id } = await (await me.post('/api/frames', { code: frame.code })).json() as { id: string };
    expect((await me.post(`/api/frames/${id}/pick`)).status).toBe(409);
  });
});

describe('альбомы', () => {
  const say = (token: string, path: string, method: string, body?: unknown) => app(new Request(new URL(path, URL_), { method, headers: { authorization: `Bearer ${token}` }, body: body === undefined ? undefined : JSON.stringify(body) }));
  const photo = { v: '1', kind: 'photo', takenAt: '2024-07-01T10:00:00', place: 'Кемер', country: 'Турция', folder: null, topics: ['море'], preview: Buffer.from('превью').toString('base64') };
  const album = (id: string, mediaIds: string[], more = {}) => ({ id, name: 'Дача', mediaIds, origin: 'hand', changedAt: new Date(now).toISOString(), ...more });
  const send = async (token: string, albums: unknown[], since = 0, gone: unknown[] = [], clock = now) =>
    await (await say(token, '/api/frame/albums', 'POST', { now: new Date(clock).toISOString(), since, albums, gone })).json() as { rev: number; albums: { id: string; name: string; mediaIds: string[] }[]; gone: string[] };
  const shelf = async (c: Awaited<ReturnType<typeof connected>>, q = '') => await (await c.me.go(`/api/frames/${c.id}/library${q}`)).json() as Record<string, unknown> & { rev: number; albums: { id: string; name: string; mediaIds: string[]; cover?: string }[]; media: { id: string }[] };

  it('рамка присылает превью, кабинет их видит, чужие – нет', async () => {
    const c = await connected();
    expect(await shelf(c)).toMatchObject({ shared: null, media: [], albums: [] });
    expect((await say(c.frame.token, '/api/frame/library/m-1', 'PUT', photo)).status).toBe(200);
    expect(await (await frameCall(c.frame.token, '/api/frame/library')).json()).toEqual({ items: { 'm-1': '1' } });
    expect(await shelf(c)).toMatchObject({ shared: true, media: [{ id: 'm-1', kind: 'photo', takenAt: '2024-07-01T10:00:00', place: 'Кемер', country: 'Турция', topics: ['море'], preview: true }] });
    const picture = await c.me.go(`/api/frames/${c.id}/media/m-1`);
    expect(picture.headers.get('content-type')).toBe('image/jpeg');
    expect(await picture.text()).toBe('превью');
    google.user = { sub: 'g-2', name: 'Чужой' };
    const other = await connected();
    for (const path of ['library', 'media/m-1']) expect((await other.me.go(`/api/frames/${c.id}/${path}`)).status).toBe(404);
    expect((await other.me.post(`/api/frames/${c.id}/albums/a`, { name: 'Моё' })).status).toBe(404);
    await say(c.frame.token, '/api/frame/library/gone', 'POST', { ids: ['m-1'] });
    expect((await shelf(c)).media).toEqual([]);
  });
  it('без изменений кабинет не качает список заново', async () => {
    const c = await connected();
    await say(c.frame.token, '/api/frame/library/m-1', 'PUT', photo);
    const { rev } = await shelf(c);
    expect(await shelf(c, `?rev=${rev}`)).toEqual({ rev });
  });
  it('правка из кабинета доходит до рамки, правка с рамки – до кабинета', async () => {
    const c = await connected();
    const first = await send(c.frame.token, [album('a', ['1', '2'])]);
    expect(first.albums).toEqual([]);
    now += 1000;
    await c.me.post(`/api/frames/${c.id}/albums/a`, { add: ['3'], remove: ['1'], cover: '3' });
    const second = await send(c.frame.token, [], first.rev);
    expect(second.albums).toMatchObject([{ id: 'a', mediaIds: ['2', '3'], cover: '3' }]);
    now += 1000;
    await send(c.frame.token, [album('a', ['2'], { name: 'Дача 2024' })], second.rev);
    expect((await shelf(c)).albums).toMatchObject([{ name: 'Дача 2024', mediaIds: ['2'] }]);
    expect((await shelf(c)).albums[0].cover).toBeUndefined();
  });
  it('побеждает последняя правка, даже если часы рамки врут', async () => {
    const c = await connected();
    const slow = now - 3600_000;
    const { rev } = await send(c.frame.token, [album('a', ['1'], { changedAt: new Date(slow).toISOString() })], 0, [], slow);
    now += 60_000;
    await c.me.post(`/api/frames/${c.id}/albums/a`, { name: 'Из кабинета' });
    now += 60_000;
    // Правка на рамке сделана раньше кабинетной.
    const late = await send(c.frame.token, [album('a', ['1'], { name: 'Старая', changedAt: new Date(slow + 30_000).toISOString() })], rev, [], slow + 120_000);
    expect(late.albums).toMatchObject([{ name: 'Из кабинета' }]);
    // А эта – позже, хотя на часах рамки всё ещё прошлый час.
    await send(c.frame.token, [album('a', ['1'], { name: 'Новая', changedAt: new Date(slow + 110_000).toISOString() })], late.rev, [], slow + 120_000);
    expect((await shelf(c)).albums).toMatchObject([{ name: 'Новая' }]);
  });
  it('удаление работает в обе стороны', async () => {
    const c = await connected();
    const { rev } = await send(c.frame.token, [album('a', ['1']), album('b', ['1'])]);
    now += 1000;
    await c.me.go(`/api/frames/${c.id}/albums/a`, { method: 'DELETE' });
    expect((await send(c.frame.token, [], rev)).gone).toEqual(['a']);
    await send(c.frame.token, [], rev, [{ id: 'b', changedAt: new Date(now).toISOString() }]);
    expect((await shelf(c)).albums).toEqual([]);
  });
  it('новый альбом, порядок и место на холсте', async () => {
    const c = await connected();
    await c.me.post(`/api/frames/${c.id}/albums/hand-1`, { name: 'Кемер', add: ['1', '2', '3'] });
    await c.me.post(`/api/frames/${c.id}/albums/hand-1`, { order: ['3', '1'] });
    await c.me.post(`/api/frames/${c.id}/board`, { item: 'album:hand-1', x: 100.4, y: -20 });
    await c.me.post(`/api/frames/${c.id}/board`, { item: 'photo:1', x: 0, y: 0 });
    await c.me.post(`/api/frames/${c.id}/board`, { item: 'photo:1', x: null });
    expect(await shelf(c)).toMatchObject({ albums: [{ name: 'Кемер', mediaIds: ['3', '1', '2'], ordered: true }], board: { 'album:hand-1': [100, -20] } });
    expect((await c.me.post(`/api/frames/${c.id}/albums/hand-2`, { add: ['1'] })).status).toBe(400);
    expect((await c.me.post(`/api/frames/${c.id}/board`, { item: 'photo:1', x: 'слева', y: 0 })).status).toBe(400);
  });
  it('отмеченное в Google Фото попадает в выбранный альбом', async () => {
    const c = await connected();
    await c.me.post(`/api/frames/${c.id}/albums/hand-1`, { name: 'Кемер' });
    expect((await c.me.post(`/api/frames/${c.id}/pick`, { album: 'нет' })).status).toBe(404);
    await c.me.post(`/api/frames/${c.id}/pick`, { album: 'hand-1' }); google.finish();
    for (const [i, x] of (await items(c.frame.token)).entries()) await frameCall(c.frame.token, `/api/frame/items/${x.id}${i < 2 ? `?media=m-${i}` : ''}`, 'DELETE');
    expect((await send(c.frame.token, [])).albums).toMatchObject([{ id: 'hand-1', mediaIds: ['m-0', 'm-1'] }]);
  });
  it('выключили на рамке или отвязали: сервер всё стирает', async () => {
    const c = await connected();
    const fill = async () => { await say(c.frame.token, '/api/frame/library/m-1', 'PUT', photo); await send(c.frame.token, [album('a', ['m-1'])]); await c.me.post(`/api/frames/${c.id}/board`, { item: 'album:a', x: 1, y: 1 }); };
    const left = () => ['library', 'albums', 'board'].map(x => db.prepare(`SELECT count(*) n FROM ${x}`).get()!.n);
    await fill();
    expect(left()).toEqual([1, 1, 1]);
    await frameCall(c.frame.token, '/api/frame/library', 'DELETE');
    expect(left()).toEqual([0, 0, 0]);
    expect(await shelf(c)).toMatchObject({ shared: false, media: [], albums: [] });
    await fill();
    expect(await shelf(c)).toMatchObject({ shared: true });
    await c.me.go(`/api/frames/${c.id}`, { method: 'DELETE' });
    expect(left()).toEqual([0, 0, 0]);
  });
  it('мусор вместо данных не принимает', async () => {
    const c = await connected();
    for (const body of [{}, { ...photo, preview: 'x'.repeat(300_000) }, { ...photo, kind: 'программа' }]) expect((await say(c.frame.token, '/api/frame/library/m-1', 'PUT', body)).status).toBe(400);
    expect((await say(c.frame.token, '/api/frame/albums', 'POST', { albums: [{ id: 'a' }] })).status).toBe(400);
  });
  it('пока рамка не привязана, превью не принимает', async () => {
    const { token } = await register();
    expect((await say(token, '/api/frame/library/m-1', 'PUT', photo)).status).toBe(409);
  });
});

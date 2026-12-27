import { createApp } from './app.ts';
import { openDb } from './db.ts';
import { fakeGoogle } from './fake-google.ts';

/** Настоящий сервер в памяти с поддельным Google: им проверяются рамка и кабинет. */
export function testServer(url = location.origin) {
  const google = fakeGoogle();
  const app = createApp({ db: openDb(':memory:'), publicUrl: url, clientId: 'client', clientSecret: 'secret', secretKey: 'секрет', fetch: google.fetch });
  let cookies = '';
  let online = true;
  const call = async (input: string | URL | Request, init: RequestInit = {}, cookie = '') => {
    if (!online) throw new TypeError('Failed to fetch');
    const headers = new Headers(init.headers);
    if (cookie) { headers.set('cookie', cookie); headers.set('origin', url); }
    return app(new Request(new URL(String(input), url), { ...init, headers, signal: undefined }));
  };
  const visit = async (path: string) => {
    const r = await call(path, {}, cookies || 'none=1');
    for (const c of r.headers.getSetCookie()) cookies = [...cookies.split('; ').filter(x => x && !x.startsWith(`${c.split('=')[0]}=`)), c.split(';')[0]].join('; ');
    return r;
  };
  const consent = async (path: string) => {
    const state = new URL((await visit(path)).headers.get('location')!).searchParams.get('state');
    return visit(`/auth/google/callback?code=1&state=${state}`);
  };
  return {
    google, setOnline(on: boolean) { online = on; },
    /** Запросы рамки: без куки. */
    frame: (async (input, init) => {
      const r = await call(input as string, init);
      // jsdom не понимает Blob из Node и превратил бы его в строку.
      const blob = async () => new Blob([new Uint8Array(await r.arrayBuffer())], { type: r.headers.get('content-type') ?? '' });
      return Object.defineProperty(r, 'blob', { value: blob });
    }) as typeof fetch,
    /** Запросы кабинета в браузере вошедшего человека. */
    cabinet: ((input, init) => call(input as string, init, cookies || 'none=1')) as typeof fetch,
    login: () => consent('/auth/google'),
    allowPhotos: () => consent('/auth/google?photos=1'),
    async post(path: string, body: unknown = {}) { return (await call(path, { method: 'POST', body: JSON.stringify(body) }, cookies)).json() as Promise<Record<string, string>>; },
    async remove(path: string) { await call(path, { method: 'DELETE' }, cookies); },
  };
}

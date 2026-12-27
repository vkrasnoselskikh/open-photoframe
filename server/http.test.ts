// @vitest-environment node
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { serve } from './http.ts';

let server: Server, url: string, dir: string;
beforeAll(async () => {
  dir = mkdtempSync(join(tmpdir(), 'site-'));
  writeFileSync(join(dir, 'index.html'), 'рамка'); writeFileSync(join(dir, 'sw.js'), '//'); writeFileSync(join(tmpdir(), 'secret.txt'), 'секрет');
  server = serve(async r => new Response(`${r.method} ${new URL(r.url).pathname} ${await r.text()}`, { headers: [['set-cookie', 'a=1'], ['set-cookie', 'b=2']] }), dir, 'https://frame.example');
  await new Promise<void>(done => server.listen(0, done));
  url = `http://localhost:${(server.address() as AddressInfo).port}`;
});
afterAll(() => { server.close(); rmSync(dir, { recursive: true }); });

it('отдаёт сайт, а рамке и кабинету – одну страницу', async () => {
  for (const path of ['/', '/cabinet', '/debug/frame']) expect(await (await fetch(url + path)).text()).toBe('рамка');
  const sw = await fetch(`${url}/sw.js`);
  expect(sw.headers.get('content-type')).toContain('javascript');
  expect(sw.headers.get('cache-control')).toBe('no-cache');
  expect((await fetch(`${url}/нет.js`)).status).toBe(404);
});
it('не отдаёт файлы вне сайта', async () => {
  expect((await fetch(`${url}/..%2fsecret.txt`)).status).toBe(404);
  expect((await fetch(`${url}/%00`)).status).toBe(404);
  expect((await fetch(`${url}/%zz`)).status).toBe(404);
});
it('передаёт запрос и обе куки, слишком большой отклоняет', async () => {
  const r = await fetch(`${url}/api/x`, { method: 'POST', body: 'привет' });
  expect(await r.text()).toBe('POST /api/x привет');
  expect(r.headers.getSetCookie()).toEqual(['a=1', 'b=2']);
  expect((await fetch(`${url}/api/x`, { method: 'POST', body: 'x'.repeat(2_100_000) })).status).toBe(413);
});

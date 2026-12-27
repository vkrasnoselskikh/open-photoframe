import { expect, test, type Page } from '@playwright/test';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { createServer } from 'node:http';
import { createApp } from '../server/app.ts';
import { openDb } from '../server/db.ts';
import { fakeGoogle } from '../server/fake-google.ts';
import { serve } from '../server/http.ts';

const freePort = () => new Promise<number>(done => { const s = createServer().listen(0, () => { const { port } = s.address() as AddressInfo; s.close(() => done(port)); }); });
const jpeg = async (page: Page, color: string) => Buffer.from(await page.evaluate(c => {
  const canvas = document.createElement('canvas'); canvas.width = 400; canvas.height = 300;
  const g = canvas.getContext('2d')!; g.fillStyle = c; g.fillRect(0, 0, 400, 300);
  return canvas.toDataURL('image/jpeg').split(',')[1];
}, color), 'base64');

test('код → вход → выбор в Google Фото → рамка скачала и показывает без сервера', async ({ browser }) => {
  const google = fakeGoogle();
  const url = `http://localhost:${await freePort()}`;
  const app = createApp({ db: openDb(':memory:'), publicUrl: url, clientId: 'c', clientSecret: 's', secretKey: 'секрет', fetch: google.fetch });
  const server: Server = serve(app, 'dist-server', url);
  await new Promise<void>(done => server.listen(Number(new URL(url).port), done));
  const tablet = await browser.newContext({ viewport: { width: 1280, height: 800 }, locale: 'ru-RU' });
  const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'ru-RU' });
  // Настоящий Google из теста не трогаем.
  await phone.route(/^https:/, r => r.fulfill({ body: 'Google Фото' }));
  try {
    const frame = await tablet.newPage();
    const foreign: string[] = [];
    frame.on('request', r => { if (!r.url().startsWith(url) && !/^(data|blob):/.test(r.url())) foreign.push(r.url()); });
    await frame.goto(url);
    await frame.waitForFunction(() => navigator.serviceWorker.controller !== null);
    google.picks = [
      { id: 'red', type: 'PHOTO', createTime: '2024-07-01T10:00:00Z', filename: 'red.heic', bytes: await jpeg(frame, 'red') },
      { id: 'blue', type: 'PHOTO', createTime: '2024-07-02T10:00:00Z', filename: 'blue.jpg', bytes: await jpeg(frame, 'blue') },
    ];
    await frame.getByRole('button', { name: /Из облака/ }).click();
    const code = (await frame.getByTestId('bind-code').textContent())!.replace(/\D/g, '');

    const consent = async (path: string) => {
      const to = (await phone.request.get(url + path, { maxRedirects: 0 })).headers().location;
      await cabinet.goto(`${url}/auth/google/callback?code=1&state=${new URL(to).searchParams.get('state')}`);
    };
    const cabinet = await phone.newPage();
    await cabinet.goto(`${url}/cabinet#${code}`);
    await expect(cabinet.getByRole('link', { name: 'Войти через Google' })).toBeVisible();
    await consent('/auth/google');
    await expect(cabinet.getByLabel('Код с экрана рамки')).toHaveValue(code);
    await cabinet.getByLabel('Чья это рамка?').fill('Рамка бабушки');
    await cabinet.getByRole('button', { name: 'Привязать' }).click();
    await expect(cabinet.getByRole('link', { name: 'Подключить Google Фото' })).toBeVisible();
    await consent('/auth/google?photos=1');
    await expect(frame.getByText('«Рамка бабушки», кабинет: Аня')).toBeVisible();

    const popup = phone.waitForEvent('page');
    await cabinet.getByRole('button', { name: 'Добавить фото' }).click();
    await expect.poll(async () => (await popup).url()).toContain('photos.google.com/picker');
    google.finish();
    await expect(cabinet.getByText('Готово: 2 фото на рамке')).toBeVisible({ timeout: 15_000 });
    expect(google.sessions.size).toBe(0);
    expect(await cabinet.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    // Холст: папка двигается, остальные стоят, место запоминается; правка доходит до рамки.
    const desk = await phone.newPage();
    await desk.setViewportSize({ width: 1280, height: 800 });
    await desk.goto(`${url}/cabinet`);
    for (const name of ['Кемер', 'Дача']) {
      await desk.getByRole('button', { name: 'Добавить на холст' }).click();
      await desk.getByRole('button', { name: 'Новый альбом' }).click();
      await desk.getByLabel('Название альбома').fill(name);
      await desk.getByRole('button', { name: 'Создать' }).click();
      if (name === 'Кемер') {
        await desk.getByRole('searchbox').fill('летом');
        await expect(desk.getByTestId('found')).toHaveCount(2);
        await desk.getByTestId('found').first().click();
        await expect.poll(() => desk.getByTestId('page').locator('img').evaluate((i: HTMLImageElement) => i.naturalWidth)).toBeGreaterThan(100);
      }
      await desk.getByRole('button', { name: 'К холсту' }).click();
    }
    const box = async (name: RegExp) => { const b = (await desk.getByRole('button', { name }).boundingBox())!; return [Math.round(b.x), Math.round(b.y)]; };
    const still = await box(/^Дача/), [x, y] = await box(/^Кемер/);
    await desk.mouse.move(x + 60, y + 60); await desk.mouse.down(); await desk.mouse.move(x + 300, y + 200); await desk.mouse.move(x + 560, y + 260); await desk.mouse.up();
    expect(await box(/^Кемер/)).toEqual([x + 500, y + 200]);
    expect(await box(/^Дача/)).toEqual(still);
    await desk.waitForTimeout(500);
    await desk.reload();
    await expect.poll(() => box(/^Кемер/)).toEqual([x + 500, y + 200]);
    expect(await box(/^Дача/)).toEqual(still);
    await frame.evaluate(() => window.dispatchEvent(new Event('online')));
    await expect.poll(() => frame.evaluate(async () => (await (await fetch('/api/frame/albums', { method: 'POST', headers: { authorization: `Bearer ${(JSON.parse(localStorage.getItem('photoframe-link')!) as { token: string }).token}` }, body: JSON.stringify({ now: new Date().toISOString(), albums: [] }) })).json() as { albums: { name: string }[] }).albums.length)).toBe(2);
    await desk.close();
    // Кабинет на том же планшете не подменяется рамкой из кеша.
    const same = await tablet.newPage();
    await same.goto(`${url}/cabinet`);
    await expect(same.getByRole('link', { name: 'Войти через Google' })).toBeVisible();
    await same.close();

    server.closeAllConnections(); await new Promise(done => server.close(done));
    await frame.goto('about:blank');
    await frame.goto(url);
    await expect(frame.locator('img.whole')).toBeVisible();
    expect(await frame.locator('img.whole').evaluate((i: HTMLImageElement) => i.naturalWidth)).toBe(400);
    expect(foreign).toEqual([]);
  } finally {
    if (server.listening) { server.closeAllConnections(); server.close(); }
    await tablet.close(); await phone.close();
  }
});

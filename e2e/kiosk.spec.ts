import { expect, test, type Page } from '@playwright/test';
import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { extname, join } from 'node:path';

const TYPES: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
const APP = '/kiosk/';

/** Сайт рамки в подпапке, который можно выключить и обновить. */
class Site {
  dir = ''; server!: Server; url = ''; port = 0;
  async start() {
    this.dir = await mkdtemp(join(tmpdir(), 'frame-'));
    await cp('dist-kiosk', this.dir, { recursive: true });
    await this.on();
  }
  async on() {
    this.server = createServer(async (q, r) => {
      const path = new URL(q.url!, 'http://x').pathname;
      const file = path.startsWith(APP) ? path.slice(APP.length) || 'index.html' : 'none';
      try {
        const body = await readFile(join(this.dir, extname(file) ? file : 'index.html'));
        r.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'text/html' }).end(body);
      } catch { r.writeHead(404).end(); }
    });
    await new Promise<void>(done => this.server.listen(this.port, done));
    this.port = (this.server.address() as AddressInfo).port;
    this.url = `http://localhost:${this.port}${APP}`;
  }
  async off() { this.server.closeAllConnections(); await new Promise(done => this.server.close(done)); }
  async stop() { if (this.server.listening) await this.off(); await rm(this.dir, { recursive: true }); }
  async edit(file: string, f: (s: string) => string) { const p = join(this.dir, file); await writeFile(p, f(await readFile(p, 'utf8'))); }
  /** Новая версия отличается заголовком страницы. */
  async release(title: string, missing = false) {
    await this.edit('index.html', s => s.replace(/<title>.*<\/title>/, `<title>${title}</title>`));
    await this.edit('sw.js', s => s.replace(/const VERSION = "[^"]*"/, `const VERSION = "${title}"`).replace('const FILES = [', missing ? 'const FILES = ["assets/lost.js",' : 'const FILES = ['));
  }
}

let site: Site;
test.beforeEach(async () => { site = new Site(); await site.start(); });
test.afterEach(() => site.stop());

const picture = (page: Page, color: string) => page.evaluate(async c => {
  const canvas = document.createElement('canvas'); canvas.width = 300; canvas.height = 500;
  const g = canvas.getContext('2d')!; g.fillStyle = c; g.fillRect(0, 0, 300, 500);
  return canvas.toDataURL('image/png').split(',')[1];
}, color);
/** Вставляет в JPEG координаты съёмки, как это делает камера телефона. */
function withGps(jpeg: Buffer, lat: number, lon: number): Buffer {
  const degrees = (v: number) => { const b = Buffer.alloc(24); [Math.floor(v), 1, Math.round((v % 1) * 6e5), 1e4, 0, 1].forEach((n, i) => b.writeUInt32BE(n, i * 4)); return b; };
  const entry = (tag: number, type: number, count: number, value: number | string) => {
    const b = Buffer.alloc(12); b.writeUInt16BE(tag, 0); b.writeUInt16BE(type, 2); b.writeUInt32BE(count, 4);
    if (typeof value === 'string') b.write(value, 8); else b.writeUInt32BE(value, 8);
    return b;
  };
  const count = (n: number) => { const b = Buffer.alloc(2); b.writeUInt16BE(n); return b; };
  const end = Buffer.alloc(4);
  const tiff = Buffer.concat([Buffer.from('MM\0*\0\0\0\b', 'latin1'), count(1), entry(0x8825, 4, 1, 26), end,
    count(4), entry(1, 2, 2, lat < 0 ? 'S' : 'N'), entry(2, 5, 3, 80), entry(3, 2, 2, lon < 0 ? 'W' : 'E'), entry(4, 5, 3, 104), end, degrees(Math.abs(lat)), degrees(Math.abs(lon))]);
  const body = Buffer.concat([Buffer.from('Exif\0\0', 'latin1'), tiff]);
  const head = Buffer.from([0xff, 0xe1, 0, 0]); head.writeUInt16BE(body.length + 2, 2);
  return Buffer.concat([jpeg.subarray(0, 2), head, body, jpeg.subarray(2)]);
}
const ready = (page: Page) => page.waitForFunction(() => navigator.serviceWorker.controller !== null);
const addPhotos = async (page: Page, ...colors: string[]) => {
  const files = [];
  for (const c of colors) files.push({ name: `${c}.png`, mimeType: 'image/png', buffer: Buffer.from(await picture(page, c), 'base64') });
  await page.locator('input[type=file][accept]').setInputFiles(files);
  await page.getByRole('button', { name: 'Скопировать все' }).click();
  await page.getByRole('button', { name: 'Смотреть' }).click();
  await expect(page.locator('img.whole')).toBeVisible();
};
const update = (page: Page) => page.evaluate(async () => {
  const r = (await navigator.serviceWorker.getRegistration())!;
  await r.update().catch(() => {});
  const w = r.installing;
  if (w) await new Promise<void>(done => w.addEventListener('statechange', () => { if (w.state === 'installed' || w.state === 'redundant') done(); }));
  return r.waiting !== null;
});

test('без сети рамка открывается заново и показывает свои фото; чужих запросов нет', async ({ page }) => {
  const foreign: string[] = [];
  page.on('request', r => { if (!/^(http:\/\/localhost|data:|blob:)/.test(r.url())) foreign.push(r.url()); });
  await page.goto(site.url);
  await ready(page);
  await addPhotos(page, 'red', 'blue');
  await page.evaluate(() => { localStorage.setItem('photoframe-settings', JSON.stringify({ settings: { secondsPerPhoto: 5 }, settingsChangedAt: {} })); });
  await site.off();
  await page.goto('about:blank');
  await page.goto(site.url);
  const img = page.locator('img.whole');
  await expect(img).toBeVisible();
  expect(await img.evaluate((i: HTMLImageElement) => i.naturalWidth)).toBe(300);
  const first = await page.getByTestId('photo').getAttribute('data-id');
  await expect(page.getByTestId('photo')).not.toHaveAttribute('data-id', first!, { timeout: 8_000 });
  expect(foreign).toEqual([]);
  // Прототип тоже открывается и не видит фото рамки.
  await page.goto(`${site.url}debug/frame`);
  await expect(page.getByRole('heading', { name: 'Добавьте фото' })).toBeVisible();
});

test('новая версия ждёт минуту покоя и не прерывает добавление фото', async ({ page }) => {
  await page.clock.install();
  await page.goto(site.url);
  await ready(page);
  await addPhotos(page, 'red');
  await page.getByTestId('show').click({ position: { x: 200, y: 200 } });
  await page.getByRole('button', { name: 'Фотографии' }).click();
  await page.getByRole('button', { name: 'Добавить' }).click();
  await site.release('Вторая');
  expect(await update(page)).toBe(true);
  await page.clock.fastForward(50_000);
  await expect(page).toHaveTitle('Фоторамка');
  await expect(page.getByRole('heading', { name: 'Добавьте фото' })).toBeVisible();
  await page.clock.fastForward(20_000); // рамка вернулась к показу
  await expect(page.getByTestId('show')).toBeVisible();
  await expect(page).toHaveTitle('Фоторамка');
  await page.clock.fastForward(61_000);
  await expect(page).toHaveTitle('Вторая');
  await expect(page.locator('img.whole')).toBeVisible();
});

test('обновление ждёт, пока занята другая вкладка рамки', async ({ context, page }) => {
  await context.clock.install();
  await page.goto(site.url);
  await ready(page);
  await addPhotos(page, 'red');
  const other = await context.newPage();
  await other.goto(site.url);
  await other.getByTestId('show').click({ position: { x: 200, y: 200 } });
  await other.getByRole('button', { name: 'Фотографии' }).click();
  await other.getByRole('button', { name: 'Добавить' }).click();
  const chooser = other.waitForEvent('filechooser');
  await other.getByRole('button', { name: /Выбрать файлы/ }).click();
  await chooser;
  await site.release('Вторая');
  expect(await update(page)).toBe(true);
  await page.clock.fastForward(61_000);
  await page.clock.fastForward(61_000);
  await expect(other.getByRole('heading', { name: 'Добавьте фото' })).toBeVisible();
  await expect(page).toHaveTitle('Фоторамка');
  await other.locator('input[accept]').dispatchEvent('cancel');
  await other.getByRole('button', { name: 'Назад' }).click();
  await other.getByRole('button', { name: 'Назад' }).click();
  await page.clock.fastForward(61_000);
  await expect(page).toHaveTitle('Вторая');
});

test('фото, которые не удалось принять, не пропадают молча', async ({ page }) => {
  await page.goto(site.url);
  await ready(page);
  await page.evaluate(() => {
    // Тело, которое worker не сможет разобрать как форму.
    const form = document.createElement('form'); form.method = 'post'; form.enctype = 'text/plain'; form.action = 'share';
    document.body.append(form); form.submit();
  });
  await expect(page.getByRole('heading', { name: 'Не удалось принять фото' })).toBeVisible();
});

test('версия, которая скачалась не целиком, не ставится', async ({ page }) => {
  await page.clock.install();
  await page.goto(site.url);
  await ready(page);
  await addPhotos(page, 'red');
  await site.release('Битая', true);
  expect(await update(page)).toBe(false);
  await page.clock.fastForward(120_000);
  await site.off();
  await page.goto('about:blank');
  await page.goto(site.url);
  await expect(page).toHaveTitle('Фоторамка');
  await expect(page.locator('img.whole')).toBeVisible();
});

test('«Поделиться» добавляет фото сразу и не дублирует их', async ({ page }) => {
  await page.goto(site.url);
  await ready(page);
  const images = [await picture(page, 'green'), await picture(page, 'black')];
  const share = () => page.evaluate(list => {
    const form = document.createElement('form');
    form.method = 'post'; form.enctype = 'multipart/form-data'; form.action = 'share';
    const input = document.createElement('input'); input.type = 'file'; input.name = 'media'; input.multiple = true;
    const files = new DataTransfer();
    list.forEach((b, i) => files.items.add(new File([Uint8Array.from(atob(b), c => c.charCodeAt(0))], `Фото ${i}.png`, { type: 'image/png' })));
    input.files = files.files; form.append(input); document.body.append(form); form.submit();
  }, images);
  await share();
  await expect(page.getByRole('heading', { name: 'Готово: 2 новых фото' })).toBeVisible();
  await page.reload();
  await expect(page.locator('img.whole')).toBeVisible();
  await expect(page.getByRole('heading', { name: /Готово/ })).toHaveCount(0);
  await share();
  await expect(page.getByText('Уже были на рамке: 2')).toBeVisible();
});

test('браузер признаёт рамку устанавливаемой', async ({ page }) => {
  await page.goto(site.url);
  const manifest = await page.evaluate(async () => {
    const link = document.querySelector<HTMLLinkElement>('link[rel=manifest]')!;
    const m = await (await fetch(link.href)).json();
    const sizes = await Promise.all(m.icons.map(async (i: { src: string; sizes: string }) => { const b = await createImageBitmap(await (await fetch(new URL(i.src, link.href))).blob()); return `${b.width}x${b.height}` === i.sizes; }));
    return { ...m, start: new URL(m.start_url, link.href).href, sizes };
  });
  expect(manifest).toMatchObject({ name: 'Фоторамка', display: 'fullscreen', start: site.url });
  expect(manifest.sizes).toEqual([true, true, true]);
  const cdp = await page.context().newCDPSession(page);
  const { installabilityErrors } = await cdp.send('Page.getInstallabilityErrors') as { installabilityErrors: { errorId: string }[] };
  expect(installabilityErrors.map(e => e.errorId).filter(e => e !== 'in-incognito')).toEqual([]);
});

test('удалённое фото не возвращается после перезагрузки, его файл стёрт', async ({ page }) => {
  await page.goto(site.url);
  await ready(page);
  await addPhotos(page, 'red', 'blue');
  const files = () => page.evaluate(async () => {
    const m = (navigator as unknown as { storageBuckets?: { open(n: string): Promise<{ getDirectory(): Promise<FileSystemDirectoryHandle> }> } }).storageBuckets;
    const dir = m ? await (await m.open('photos')).getDirectory() : await (await navigator.storage.getDirectory()).getDirectoryHandle('photos');
    let n = 0;
    for await (const _ of (dir as unknown as { keys(): AsyncIterable<string> }).keys()) n++;
    return n;
  });
  expect(await files()).toBe(2);
  await page.getByTestId('show').click({ position: { x: 200, y: 200 } });
  await page.getByRole('button', { name: 'Удалить фото' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Удалить' }).click();
  await expect.poll(files).toBe(1);
  await page.reload();
  await expect(page.locator('img.whole')).toBeVisible();
  await page.getByTestId('show').click({ position: { x: 200, y: 200 } });
  await page.getByRole('button', { name: 'Фотографии' }).click();
  await expect(page.getByTestId('tile')).toHaveCount(1);
});

for (const [name, width, height] of [['телефон', 360, 640], ['телефон лёжа', 740, 360], ['планшет', 1280, 800]] as const) {
  test(`${name}: всё помещается, фото из пролистанного альбома открывается на весь экран`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.goto(site.url);
    /** Кнопки, которые вылезли за край или в которых не поместилась подпись. */
    const broken = () => page.evaluate(() => [...document.querySelectorAll<HTMLElement>('.frame button, .frame h1')].filter(e => {
      const r = e.getBoundingClientRect();
      return r.width > 0 && (r.left < -1 || r.right > innerWidth + 1 || e.scrollWidth > e.clientWidth + 2);
    }).map(e => e.getAttribute('aria-label') ?? e.textContent));
    expect(await broken()).toEqual([]);
    await addPhotos(page, ...Array.from({ length: 24 }, (_, i) => `hsl(${i * 15} 80% 50%)`));
    await page.getByTestId('show').click({ position: { x: 150, y: 100 } });
    expect(await broken()).toEqual([]);
    const ask = await page.getByRole('button', { name: 'Фотографии' }).boundingBox();
    expect(ask!.y + ask!.height).toBeLessThanOrEqual(height);
    await page.getByRole('button', { name: 'Фотографии' }).click();
    expect(await broken()).toEqual([]);
    await page.getByRole('button', { name: 'Выбрать', exact: true }).click();
    await page.getByTestId('tile').first().click();
    expect(await broken()).toEqual([]);
    await page.getByRole('button', { name: 'В альбом' }).click();
    await page.getByLabel('Название альбома').fill('Проверка');
    await page.getByRole('button', { name: 'Создать' }).click();
    await page.getByRole('tab', { name: 'Подборки' }).click();
    await expect(page.getByRole('button', { name: /^Проверка/ })).toBeVisible();
    expect(await broken()).toEqual([]);
    await page.getByRole('tab', { name: 'Фото', exact: true }).click();
    await page.getByTestId('tile').last().click();
    expect(await broken()).toEqual([]);
    expect(await page.getByTestId('viewer').boundingBox()).toEqual({ x: 0, y: 0, width, height });
    await page.getByRole('button', { name: 'Отметить человека' }).click();
    expect(await broken()).toEqual([]);
    await page.getByRole('button', { name: 'Отмена' }).click();
    await page.getByRole('button', { name: 'Закрыть' }).click();
    await page.getByRole('button', { name: 'Назад' }).click();
    await page.getByTestId('show').click({ position: { x: 150, y: 100 } });
    await page.getByRole('button', { name: 'Настройки' }).click();
    expect(await broken()).toEqual([]);
    await page.getByRole('button', { name: /^PIN/ }).click();
    await page.getByRole('switch').click();
    expect(await broken()).toEqual([]);
  });
}

test('без сети рамка по координатам в фото подписывает город и находит его', async ({ page }) => {
  await page.goto(site.url);
  await ready(page);
  await site.off();
  const jpeg = Buffer.from(await page.evaluate(() => { const c = document.createElement('canvas'); c.width = c.height = 200; c.getContext('2d')!.fillRect(0, 0, 200, 200); return c.toDataURL('image/jpeg').split(',')[1]; }), 'base64');
  await page.locator('input[type=file][accept]').setInputFiles({ name: '1.jpg', mimeType: 'image/jpeg', buffer: withGps(jpeg, 36.6, 30.56) });
  await page.getByRole('button', { name: 'Скопировать все' }).click();
  await page.getByRole('button', { name: 'Смотреть' }).click();
  await expect(page.getByText(/ · Кемер, Турция$/)).toBeVisible();
  await page.getByTestId('show').click();
  await page.getByRole('button', { name: 'Фотографии' }).click();
  await page.getByRole('button', { name: 'Найти' }).click();
  await page.getByRole('textbox').fill('Турция');
  await page.getByRole('button', { name: 'Найти' }).click();
  await expect(page.getByText('Нашлось: 1 фото')).toBeVisible();
  await site.on();
});

test('иконки из манифеста есть на сайте, а экран тёмный ещё до запуска рамки', async ({ page }) => {
  const manifest = await (await page.request.get(`${site.url}manifest.webmanifest`)).json() as { background_color: string; icons: { src: string; sizes: string }[] };
  await page.route('**/*.js', r => r.abort());
  await page.goto(site.url);
  const sizes = await page.evaluate(srcs => Promise.all(srcs.map(async src => { const i = new Image(); i.src = src; await i.decode(); return `${i.width}x${i.height}`; })), manifest.icons.map(i => i.src));
  expect(sizes).toEqual(manifest.icons.map(i => i.sizes));
  expect(manifest.background_color).toBe('#1b1a19');
  await expect(page.locator('html')).toHaveCSS('background-color', 'rgb(27, 26, 25)');
});

test('фото приближается двумя пальцами', async ({ browser }) => {
  const context = await browser.newContext({ hasTouch: true, viewport: { width: 1280, height: 800 }, locale: 'ru-RU' });
  const page = await context.newPage();
  await page.goto(site.url);
  await addPhotos(page, 'red');
  const cdp = await context.newCDPSession(page);
  const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', gap?: number) =>
    cdp.send('Input.dispatchTouchEvent', { type, touchPoints: gap ? [{ x: 640 - gap, y: 400, id: 1 }, { x: 640 + gap, y: 400, id: 2 }] : [] });
  const width = async () => (await page.locator('.zoom').boundingBox())!.width;
  await touch('touchStart', 100);
  for (let gap = 120; gap <= 300; gap += 20) await touch('touchMove', gap);
  await touch('touchEnd');
  await expect.poll(width).toBeCloseTo(3840, -1);
  expect(await page.evaluate(() => visualViewport!.scale)).toBe(1);
  await expect(page.getByRole('button', { name: 'Фотографии' })).toHaveCount(0);
  await context.close();
});

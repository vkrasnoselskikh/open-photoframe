import { expect, test, type Page } from '@playwright/test';

const open = async (page: Page) => {
  await page.goto('/debug');
  return { frame: page.frameLocator('iframe[title="Рамка"]'), portal: page.frameLocator('iframe[title="Кабинет"]'), panel: page.getByRole('complementary', { name: 'Панель отладки' }) };
};
type App = Awaited<ReturnType<typeof open>>;

const usb = async ({ frame, panel }: App) => {
  await panel.getByRole('button', { name: 'Вставить демо-флешку' }).click();
  await frame.getByRole('button', { name: 'Скопировать все' }).click();
  await frame.getByRole('button', { name: 'Смотреть' }).click();
  await expect(frame.getByTestId('photo')).toBeVisible();
};
const controls = async ({ frame }: App, name: string) => {
  if (!(await frame.getByRole('button', { name, exact: true }).isVisible())) await frame.getByTestId('show').click({ position: { x: 300, y: 200 } });
  await frame.getByRole('button', { name, exact: true }).click();
};
const connect = async ({ frame, portal }: App) => {
  await frame.getByRole('button', { name: /Подключить облако/ }).click();
  const code = (await frame.locator('.code').innerText()).replace(/\D/g, '');
  await portal.getByRole('button', { name: 'Войти через Google' }).click();
  await portal.getByLabel('Код рамки').fill(code);
  await portal.getByRole('button', { name: 'Привязать' }).click();
  await portal.getByLabel('Чья это рамка?').fill('Рамка бабушки');
  await portal.getByRole('button', { name: 'Дальше' }).click();
  await portal.getByRole('button', { name: /Google Drive/ }).click();
  await portal.getByRole('button', { name: 'Разрешить' }).click();
  await portal.getByRole('button', { name: 'Дальше' }).click();
  await portal.getByLabel('Кто это?').first().fill('Миша');
  await portal.getByRole('button', { name: 'Дальше' }).click();
  await portal.getByRole('button', { name: 'Миша' }).click();
  await expect(portal.getByRole('heading', { name: 'Рамка бабушки' })).toBeVisible();
};

test('1. без входа и интернета: флешка → показ → альбомы → подборка → сохранить; чужих запросов нет', async ({ page }) => {
  const foreign: string[] = [];
  page.on('request', r => { if (!/^(http:\/\/localhost|data:|blob:)/.test(r.url())) foreign.push(r.url()); });
  const app = await open(page);
  await app.panel.getByLabel('Интернет рамки').uncheck();
  await expect(app.frame.getByRole('heading', { name: 'Добавьте фото' })).toBeVisible();
  await usb(app);
  await controls(app, 'Альбомы');
  await app.frame.getByRole('tab', { name: 'Альбомы' }).click();
  await expect(app.frame.getByRole('button', { name: /Дача/ })).toBeVisible();
  await app.frame.getByRole('button', { name: 'Назад' }).click();
  await controls(app, 'Попросить');
  await app.frame.getByRole('button', { name: 'Сказать' }).click();
  await app.panel.getByLabel('Сказать фразу').fill('собери нашу свадьбу');
  await app.panel.getByRole('button', { name: 'Сказать', exact: true }).click();
  await expect(app.frame.getByText('Нашлось: 4 фото')).toBeVisible();
  await app.frame.getByRole('button', { name: 'Сохранить как альбом' }).click();
  await app.frame.getByRole('button', { name: 'Сохранить', exact: true }).click();
  await expect(app.frame.getByText('Альбом сохранён')).toBeVisible();
  expect(foreign).toEqual([]);
});

test('2. вход → код → Drive → «Миша» → рамка показывает его свежие фото', async ({ page }) => {
  const app = await open(page);
  await connect(app);
  await expect(app.frame.getByText('Рамка привязана к кабинету')).toBeVisible();
  await app.frame.getByRole('button', { name: 'Назад' }).click();
  await app.frame.getByRole('button', { name: 'Назад' }).click();
  await expect(app.frame.locator('.caption')).toContainText('вчера');
  await expect(app.frame.locator('.caption')).toContainText('Миша');
});

test('3. интернет пропал во время показа: ничего не прерывается', async ({ page }) => {
  const app = await open(page);
  await usb(app);
  await app.panel.getByLabel('Интернет рамки').uncheck();
  const first = await app.frame.getByTestId('photo').getAttribute('data-id');
  await expect(app.frame.getByTestId('photo')).not.toHaveAttribute('data-id', first!, { timeout: 15_000 });
  await expect(app.frame.getByText(/ошибк|нет сети/i)).toHaveCount(0);
});

test('4. поздравление с датой скрыто до своего дня', async ({ page }) => {
  const app = await open(page);
  await connect(app);
  const day = (n: number) => { const d = new Date(Date.now() + n * 86_400_000); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  await app.portal.getByLabel('От кого').fill('Ани');
  await app.portal.getByLabel('В определённый день').check();
  await app.portal.getByLabel('День показа').fill(day(4));
  await app.portal.getByRole('button', { name: 'Отправить' }).click();
  await expect(app.portal.getByText('Поздравление отправлено')).toBeVisible();
  await app.frame.getByRole('button', { name: 'Назад' }).click();
  await expect(app.frame.getByRole('heading', { name: /Вам поздравление/ })).toHaveCount(0);
  await app.panel.getByLabel('Сегодня').fill(day(4));
  await expect(app.frame.getByRole('heading', { name: 'Вам поздравление от Ани' })).toBeVisible();
  await expect(app.frame.getByTestId('video')).toHaveCount(0);
  await app.frame.getByRole('button', { name: 'Смотреть' }).click();
  await expect(app.frame.getByTestId('video')).toBeVisible();
});

test('5. подборка сразу и уточнение потом: медленная модель и без модели', async ({ page }) => {
  const app = await open(page);
  await usb(app);
  await app.panel.getByLabel('Интернет рамки').uncheck();
  await app.panel.getByLabel('Модель на планшете').selectOption('slow');
  await controls(app, 'Попросить');
  const ask = async () => { await app.frame.getByRole('textbox').fill('собери нашу свадьбу'); await app.frame.getByRole('button', { name: 'Найти' }).click(); };
  await ask();
  await expect(app.frame.getByText('Нашлось: 4 фото')).toBeVisible();
  await expect(app.frame.getByText('Уточняю…')).toBeVisible();
  await expect(app.frame.getByText('Уточняю…')).toBeHidden({ timeout: 15_000 });
  await expect(app.frame.getByText('Нашлось: 4 фото')).toBeVisible();
  await app.panel.getByLabel('Модель на планшете').selectOption('none');
  await ask();
  await expect(app.frame.getByText('Нашлось: 4 фото')).toBeVisible();
  await expect(app.frame.getByText('Уточняю…')).toHaveCount(0);
});

test('6. рамка не в сети: изменение из кабинета ждёт и применяется', async ({ page }) => {
  const app = await open(page);
  await connect(app);
  await app.panel.getByLabel('Интернет рамки').uncheck();
  await app.portal.getByLabel('Кого показывать на рамке?').selectOption({ label: 'Всех' });
  await expect(app.portal.getByText('Применится, когда рамка будет в сети')).toBeVisible();
  await app.panel.getByLabel('Интернет рамки').check();
  await expect(app.portal.getByText('Применится, когда рамка будет в сети')).toHaveCount(0);
  await expect(app.portal.getByLabel('Кого показывать на рамке?')).toHaveValue('');
});

test('7. свои файлы: копируются, переживают перезагрузку, повторно не дублируются', async ({ page }) => {
  await page.goto('/debug/send');
  const png = (color: string) => page.evaluate(async c => {
    const canvas = document.createElement('canvas'); canvas.width = 300; canvas.height = 500;
    const g = canvas.getContext('2d')!; g.fillStyle = c; g.fillRect(0, 0, 300, 500);
    return canvas.toDataURL('image/png').split(',')[1];
  }, color);
  const files = [
    { name: 'a.png', mimeType: 'image/png', buffer: Buffer.from(await png('red'), 'base64') },
    { name: 'b.png', mimeType: 'image/png', buffer: Buffer.from(await png('blue'), 'base64') },
    { name: 'broken.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('не картинка') },
  ];
  await page.getByLabel('Выбрать фото').setInputFiles(files);
  await expect(page.getByText('Отправлено: 2 фото')).toBeVisible();
  await expect(page.getByText(/Пропущено: 1/)).toBeVisible();
  await page.getByLabel('Выбрать фото').setInputFiles(files);
  await expect(page.getByText('Уже были на рамке: 2')).toBeVisible();
  await page.goto('/debug/frame');
  const img = page.locator('img.whole');
  await expect(img).toBeVisible();
  expect(await img.evaluate((i: HTMLImageElement) => i.naturalWidth)).toBe(300);
});

// Рисует иконки приложения: node scripts/build-icons.cjs (нужен Playwright). Цвета и волны – как у кругов в Decor.tsx.
const { chromium } = require('playwright');
const { join } = require('node:path');

const zigzag = Array.from({ length: 11 }, (_, row) => {
  const y = -260 + row * 52;
  return `M-300 ${y}${Array.from({ length: 20 }, (_, i) => `L${-270 + i * 30} ${y + (i % 2 ? 0 : -30)}`).join('')}`;
}).join('');
const art = scale => `<rect width="512" height="512" fill="#1b1a19"/>
  <g transform="translate(256 256) scale(${scale})">
    <circle cx="-62" cy="62" r="128" fill="none" stroke="#ee635a" stroke-width="9"/>
    <clipPath id="disc"><circle cx="38" cy="-38" r="162"/></clipPath>
    <circle cx="38" cy="-38" r="162" fill="#1b1a19"/>
    <g clip-path="url(#disc)"><path transform="translate(38 -38) rotate(-22)" d="${zigzag}" fill="none" stroke="#ee635a" stroke-width="22" stroke-linejoin="miter"/></g>
  </g>`;

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage();
  // У maskable Android сам обрезает края, поэтому рисунок чуть меньше, а фон до края.
  for (const [name, size, radius, scale] of [['icon-waves-192', 192, 112, 1.08], ['icon-waves-512', 512, 112, 1.08], ['icon-waves-maskable', 512, 0, 0.88], ['icon-waves-apple', 180, 0, 1.02]]) {
    await page.setViewportSize({ width: size, height: size });
    await page.setContent(`<body style="margin:0"><svg style="display:block;border-radius:${(radius / 512) * size}px" viewBox="0 0 512 512" width="${size}">${art(scale)}</svg>`);
    await page.screenshot({ path: join(__dirname, '../public', `${name}.png`), omitBackground: true });
  }
  await browser.close();
})();

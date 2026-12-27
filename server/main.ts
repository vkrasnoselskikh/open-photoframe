import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { createApp } from './app.ts';
import { openDb } from './db.ts';
import { serve } from './http.ts';

const { PUBLIC_URL, GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, SECRET_KEY, FRAME_ORIGINS = '', PORT = '8787', DB = 'data/photoframe.db', SITE = 'dist' } = process.env;
const missing = Object.entries({ PUBLIC_URL, GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, SECRET_KEY }).filter(([, v]) => !v).map(([k]) => k);
const stop = (why: string): never => { console.error(why); process.exit(1); };
if (missing.length) stop(`Не заданы: ${missing.join(', ')}. Что это такое, написано в docs/server.md`);
if (SECRET_KEY!.length < 32) stop('SECRET_KEY должен быть не короче 32 знаков: openssl rand -base64 32');
const { origin, protocol, hostname } = new URL(PUBLIC_URL!);
if (protocol !== 'https:' && hostname !== 'localhost') stop('PUBLIC_URL должен начинаться с https://: без этого рамка не работает без сети, а Google не пускает');

mkdirSync(dirname(DB), { recursive: true });
const db = openDb(DB);
const app = createApp({
  db, publicUrl: origin, clientId: GOOGLE_CLIENT_ID!, clientSecret: GOOGLE_CLIENT_SECRET!, secretKey: SECRET_KEY!,
  frameOrigins: FRAME_ORIGINS.split(',').map(s => s.trim()).filter(Boolean),
});
const server = serve(app, SITE, origin).listen(Number(PORT), () => console.log(`Рамка: ${origin}/  Кабинет: ${origin}/cabinet  Порт: ${PORT}`));
for (const signal of ['SIGINT', 'SIGTERM'] as const) process.on(signal, () => { server.close(() => { db.close(); process.exit(0); }); server.closeAllConnections(); });

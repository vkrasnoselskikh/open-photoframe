import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { extname, resolve, sep } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import type { ReadableStream } from 'node:stream/web';
import type { App } from './app.ts';

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.webmanifest': 'application/manifest+json',
  '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8',
};
/** Хватает на список из 50 тысяч снимков. */
const MAX_BODY = 2 * 1024 * 1024;

async function site(dir: string, path: string, res: ServerResponse) {
  let name: string;
  try { name = decodeURIComponent(path); } catch { return void res.writeHead(404).end(); }
  // /cabinet и /debug/… – страницы того же приложения.
  const file = resolve(dir, `.${extname(name) ? name : '/index.html'}`);
  const found = !name.includes('\0') && file.startsWith(resolve(dir) + sep) && await stat(file).catch(() => null);
  if (!found || !found.isFile()) return void res.writeHead(404).end();
  res.writeHead(200, {
    'content-type': TYPES[extname(file)] ?? 'application/octet-stream', 'content-length': found.size,
    // У файлов из assets имя меняется вместе с содержимым.
    'cache-control': name.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache',
  });
  await pipeline(createReadStream(file), res);
}

async function api(app: App, publicUrl: string, req: IncomingMessage, res: ServerResponse) {
  const parts: Buffer[] = [];
  let size = 0;
  for await (const part of req) { size += (part as Buffer).length; if (size > MAX_BODY) return void res.writeHead(413, { connection: 'close' }).end(); parts.push(part as Buffer); }
  const headers = new Headers();
  for (const [k, v] of Object.entries(req.headers)) if (v !== undefined) headers.set(k, String(v));
  const answer = await app(new Request(new URL(req.url!, publicUrl), { method: req.method, headers, body: size ? Buffer.concat(parts) : undefined }));
  answer.headers.forEach((v, k) => { if (k !== 'set-cookie') res.setHeader(k, v); });
  const cookies = answer.headers.getSetCookie();
  if (cookies.length) res.setHeader('set-cookie', cookies);
  res.writeHead(answer.status);
  if (answer.body) await pipeline(Readable.fromWeb(answer.body as ReadableStream), res); else res.end();
}

/** Рамка, кабинет и API на одном адресе. */
export function serve(app: App, dir: string, publicUrl: string): Server {
  return createServer((req, res) => {
    res.setHeader('x-content-type-options', 'nosniff');
    res.setHeader('referrer-policy', 'same-origin');
    res.setHeader('x-frame-options', 'SAMEORIGIN');
    const path = (req.url ?? '/').split('?')[0];
    const work = /^\/(api|auth)\//.test(path) ? api(app, publicUrl, req, res)
      : req.method === 'GET' || req.method === 'HEAD' ? site(dir, path, res) : Promise.resolve(void res.writeHead(405).end());
    work.catch((e: unknown) => {
      // Рамку выключили посреди скачивания – обычное дело.
      if ((e as { code?: string }).code !== 'ERR_STREAM_PREMATURE_CLOSE') console.error(e);
      if (!res.headersSent) res.writeHead(500).end(); else res.destroy();
    });
  });
}

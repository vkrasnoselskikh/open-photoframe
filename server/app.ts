import { createCipheriv, createDecipheriv, createHash, randomBytes, randomInt, scryptSync } from 'node:crypto';
import type { Db } from './db.ts';
import { Bad, createShelf } from './shelf.ts';
import { createGoogle, NeedsConsent, PickGone } from './google.ts';

export interface Config {
  db: Db;
  /** Адрес сервера снаружи, без косой черты в конце. */
  publicUrl: string;
  clientId: string;
  clientSecret: string;
  /** Им зашифрованы ключи Google в базе. */
  secretKey: string;
  /** С каких ещё сайтов могут обращаться рамки. */
  frameOrigins?: string[];
  fetch?: typeof fetch;
  now?: () => number;
}
export type App = (r: Request) => Promise<Response>;

const MINUTE = 60_000;
const CODE_MS = 10 * MINUTE;
const LOGIN_MS = 90 * 24 * 60 * MINUTE;
/** Ссылки Google живут 60 минут, берём с запасом. */
const LINKS_MS = 50 * MINUTE;
const MAX_TRIES = 10;
const MAX_NEW_FRAMES = 1000;

interface User { id: string; name: string; google: string | null }
interface Frame { id: string; user_id: string | null; name: string; code: string | null; code_expires: number | null; seen: number }
interface Pick { id: string; frame_id: string; user_id: string; session: string; state: 'open' | 'ready' | 'done' | 'expired'; total: number; left: number }
interface Item { id: string; pick_id: string; google_id: string; kind: 'photo' | 'video'; name: string; taken: string | null }

class Fail extends Error {
  status: number;
  constructor(status: number, problem: string) { super(problem); this.status = status; }
}

const secret = () => randomBytes(32).toString('base64url');
const newId = () => randomBytes(12).toString('base64url');
const hash = (s: string) => createHash('sha256').update(s).digest('base64url');
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
const redirect = (to: string, ...cookies: string[]) => { const headers = new Headers({ location: to, 'cache-control': 'no-store' }); cookies.forEach(c => headers.append('set-cookie', c)); return new Response(null, { status: 302, headers }); };

function vault(secretKey: string) {
  const key = scryptSync(secretKey, 'photoframe', 32);
  return {
    lock(text: string) { const iv = randomBytes(12); const c = createCipheriv('aes-256-gcm', key, iv); const body = Buffer.concat([c.update(text), c.final()]); return Buffer.concat([iv, c.getAuthTag(), body]).toString('base64url'); },
    open(sealed: string) { const b = Buffer.from(sealed, 'base64url'); const d = createDecipheriv('aes-256-gcm', key, b.subarray(0, 12)); d.setAuthTag(b.subarray(12, 28)); return Buffer.concat([d.update(b.subarray(28)), d.final()]).toString(); },
  };
}

export function createApp({ db, publicUrl, clientId, clientSecret, secretKey, frameOrigins = [], fetch = globalThis.fetch, now = Date.now }: Config): App {
  const google = createGoogle({ clientId, clientSecret, redirect: `${publicUrl}/auth/google/callback`, fetch });
  const { lock, open } = vault(secretKey);
  const get = <T>(sql: string, ...args: (string | number | null)[]) => db.prepare(sql).get(...args) as T | undefined;
  const all = <T>(sql: string, ...args: (string | number | null)[]) => db.prepare(sql).all(...args) as T[];
  const run = (sql: string, ...args: (string | number | null)[]) => db.prepare(sql).run(...args);
  const together = (f: () => void) => { db.exec('BEGIN IMMEDIATE'); try { f(); db.exec('COMMIT'); } catch (e) { db.exec('ROLLBACK'); throw e; } };

  // --- люди
  const cookie = (name: string, value: string, seconds: number) => `${name}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${seconds}${publicUrl.startsWith('https:') ? '; Secure' : ''}`;
  const cookies = (r: Request) => new Map((r.headers.get('cookie') ?? '').split('; ').map(c => { const i = c.indexOf('='); return [c.slice(0, i), c.slice(i + 1)] as const; }));
  const whoIs = (r: Request) => get<User>('SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.hash = ? AND s.expires > ?', hash(cookies(r).get('session') ?? ''), now());
  const person = (r: Request) => {
    // Кука уходит и с чужих сайтов: менять что-либо можно только из кабинета.
    if (r.method !== 'GET' && r.headers.get('origin') !== publicUrl) throw new Fail(403, 'origin');
    return whoIs(r) ?? (() => { throw new Fail(401, 'login'); })();
  };

  const keys = new Map<string, { key: string; until: number }>();
  const forget = (userId: string) => { keys.delete(userId); run('UPDATE users SET google = NULL WHERE id = ?', userId); };
  const access = async (userId: string) => {
    const known = keys.get(userId);
    if (known && known.until > now()) return known.key;
    const sealed = get<User>('SELECT * FROM users WHERE id = ?', userId)?.google;
    if (!sealed) throw new NeedsConsent();
    try {
      const { key, seconds } = await google.access(open(sealed));
      keys.set(userId, { key, until: now() + seconds * 1000 - MINUTE });
      return key;
    } catch (e) { if (e instanceof NeedsConsent) forget(userId); throw e; }
  };

  // --- рамки
  const newCode = () => {
    for (;;) {
      const code = String(randomInt(1_000_000)).padStart(6, '0');
      if (!get('SELECT 1 FROM frames WHERE code = ? AND code_expires > ?', code, now())) return { code, expires: now() + CODE_MS };
    }
  };
  const frameOf = (r: Request) => {
    const token = /^Bearer (.+)$/.exec(r.headers.get('authorization') ?? '')?.[1];
    const frame = token && get<Frame>('SELECT * FROM frames WHERE hash = ?', hash(token));
    if (!frame) throw new Fail(401, 'frame');
    run('UPDATE frames SET seen = ? WHERE id = ?', now(), frame.id);
    return frame;
  };
  const boundFrame = (r: Request) => { const f = frameOf(r); if (!f.user_id) throw new Fail(409, 'unbound'); return f.id; };
  const ownFrame = (r: Request, id: string) => { if (!get('SELECT 1 FROM frames WHERE id = ? AND user_id = ?', id, person(r).id)) throw new Fail(404, 'frame'); return id; };
  const shelf = createShelf(db, now);
  const body = (r: Request): Promise<unknown> => r.json().catch(() => null);
  const tries = new Map<string, { n: number; until: number }>();

  // --- выбор в Google Фото
  const PICK = 'SELECT p.*, f.user_id FROM picks p JOIN frames f ON f.id = p.frame_id';
  const links = new Map<string, { urls: Map<string, string>; until: number }>();
  const remember = (pick: Pick, items: { id: string; mediaFile: { baseUrl: string } }[]) => {
    for (const [k, v] of links) if (v.until <= now()) links.delete(k);
    links.set(pick.id, { urls: new Map(items.map(i => [i.id, i.mediaFile.baseUrl])), until: now() + LINKS_MS });
  };
  const expire = (pick: Pick) => together(() => { run('DELETE FROM items WHERE pick_id = ?', pick.id); run("UPDATE picks SET state = 'expired' WHERE id = ?", pick.id); links.delete(pick.id); });
  /** Узнаёт у Google, закончил ли человек выбирать. */
  const refresh = async (pick: Pick) => {
    if (pick.state !== 'open') return;
    try {
      const key = await access(pick.user_id);
      if (!(await google.pickReady(key, pick.session))) return;
      const items = (await google.picked(key, pick.session)).filter(i => i.type === 'PHOTO' || i.type === 'VIDEO');
      together(() => {
        // Пока спрашивали Google, то же самое мог сделать соседний запрос.
        if (get<Pick>('SELECT * FROM picks WHERE id = ?', pick.id)?.state !== 'open') return;
        items.forEach((x, n) => run('INSERT OR IGNORE INTO items VALUES (?, ?, ?, ?, ?, ?, ?)', newId(), pick.id, x.id, x.type === 'VIDEO' ? 'video' : 'photo', x.mediaFile.filename ?? '', x.createTime ?? null, n));
        const total = get<{ n: number }>('SELECT count(*) n FROM items WHERE pick_id = ?', pick.id)!.n;
        run('UPDATE picks SET state = ?, total = ?, left = ? WHERE id = ?', total ? 'ready' : 'done', total, total, pick.id);
      });
      remember(pick, items);
    } catch (e) { if (e instanceof PickGone) expire(pick); else throw e; }
  };
  /** media – каким снимком на рамке стал этот файл. */
  const done = async (item: Item, pick: Pick, media: string | null = null) => {
    together(() => {
      const album = media && get<{ album_id: string }>('SELECT album_id FROM pick_albums WHERE pick_id = ?', pick.id)?.album_id;
      if (album && shelf.has(pick.frame_id, album)) shelf.edit(pick.frame_id, album, { add: [media] });
      run('DELETE FROM items WHERE id = ?', item.id); run("UPDATE picks SET left = left - 1, state = CASE left WHEN 1 THEN 'done' ELSE state END WHERE id = ?", pick.id);
    });
    if (get('SELECT 1 FROM items WHERE pick_id = ?', pick.id)) return;
    links.delete(pick.id);
    // Уборка: если не получится, сеанс истечёт сам.
    try { await google.endPick(await access(pick.user_id), pick.session); } catch (e) { console.error('Не закрыли сеанс выбора:', e); }
  };
  const file = async (item: Item, pick: Pick) => {
    try {
      const key = await access(pick.user_id);
      if (!((links.get(pick.id)?.until ?? 0) > now())) remember(pick, await google.picked(key, pick.session));
      const url = links.get(pick.id)!.urls.get(item.google_id);
      const r = url && await google.download(key, url, item.kind);
      if (!r || r.status === 404) { await done(item, pick); throw new Fail(410, 'gone'); }
      if (!r.ok || !r.body) { links.delete(pick.id); await r.body?.cancel(); throw new Fail(502, 'google'); }
      const headers = new Headers({ 'content-type': r.headers.get('content-type') ?? 'application/octet-stream', 'cache-control': 'no-store' });
      const size = r.headers.get('content-length');
      if (size && !r.headers.get('content-encoding')) headers.set('content-length', size);
      return new Response(r.body, { headers });
    } catch (e) { if (e instanceof PickGone) { expire(pick); throw new Fail(410, 'expired'); } throw e; }
  };

  type Handler = (r: Request, id: string, url: URL, second: string) => Promise<Response> | Response;
  const routes: [string, RegExp, Handler][] = [
    ['GET', /^\/api\/health$/, () => json({ ok: true })],

    ['GET', /^\/auth\/google$/, (r, _, url) => {
      const photos = url.searchParams.get('photos') === '1';
      if (photos && !whoIs(r)) return redirect('/cabinet');
      const state = secret(), verifier = secret();
      return redirect(google.consentUrl(state, hash(verifier), photos), cookie('oauth', `${state}.${verifier}.${photos ? 1 : 0}`, 600));
    }],
    ['GET', /^\/auth\/google\/callback$/, async (r, _, url) => {
      const over = cookie('oauth', '', 0);
      const [state, verifier, photos] = (cookies(r).get('oauth') ?? '').split('.');
      const code = url.searchParams.get('code');
      if (!state || state !== url.searchParams.get('state')) return redirect('/cabinet?problem=login', over);
      // Человек передумал на странице Google.
      if (!code) return redirect(photos === '1' ? '/cabinet?problem=consent' : '/cabinet?problem=login', over);
      const me = await google.login(code, verifier).catch((e: unknown) => { console.error(e); return null; });
      if (!me) return redirect('/cabinet?problem=login', over);
      if (photos === '1') {
        const user = whoIs(r);
        if (!user) return redirect('/cabinet?problem=login', over);
        if (!me.photos || !me.refresh) return redirect('/cabinet?problem=consent', over);
        keys.delete(user.id);
        run('UPDATE users SET google = ? WHERE id = ?', lock(me.refresh), user.id);
        return redirect('/cabinet', over);
      }
      run('INSERT INTO users (id, sub, name) VALUES (?, ?, ?) ON CONFLICT (sub) DO UPDATE SET name = excluded.name', newId(), me.sub, me.name);
      const session = secret();
      run('DELETE FROM sessions WHERE expires <= ?', now());
      run('INSERT INTO sessions VALUES (?, ?, ?)', hash(session), get<User>('SELECT * FROM users WHERE sub = ?', me.sub)!.id, now() + LOGIN_MS);
      return redirect('/cabinet', over, cookie('session', session, LOGIN_MS / 1000));
    }],
    ['POST', /^\/auth\/logout$/, r => {
      person(r);
      run('DELETE FROM sessions WHERE hash = ?', hash(cookies(r).get('session')!));
      const out = json({}); out.headers.append('set-cookie', cookie('session', '', 0)); return out;
    }],

    // Кабинет
    ['GET', /^\/api\/me$/, r => { const u = person(r); return json({ name: u.name, photos: u.google !== null }); }],
    ['GET', /^\/api\/frames$/, r => json({ frames: all<Frame>('SELECT * FROM frames WHERE user_id = ? ORDER BY name', person(r).id).map(f => ({
      id: f.id, name: f.name, seenAt: new Date(f.seen).toISOString(),
      // Кабинет могли закрыть и открыть снова: показываем, чем кончился последний выбор.
      pick: get("SELECT id, state, total, left FROM picks WHERE frame_id = ? AND state <> 'open' ORDER BY created DESC", f.id) ?? null,
    })) })],
    ['POST', /^\/api\/frames$/, async r => {
      const user = person(r);
      const { code, name } = await r.json().catch(() => ({})) as { code?: unknown; name?: unknown };
      const t = tries.get(user.id);
      const failed = t && t.until > now() ? t : { n: 0, until: now() + CODE_MS };
      if (failed.n >= MAX_TRIES) throw new Fail(429, 'tries');
      const frame = typeof code === 'string' && get<Frame>('SELECT * FROM frames WHERE code = ? AND code_expires > ? AND user_id IS NULL', code.replace(/\D/g, ''), now());
      if (!frame) { failed.n++; tries.set(user.id, failed); throw new Fail(404, 'code'); }
      tries.delete(user.id);
      run('UPDATE frames SET user_id = ?, name = ?, code = NULL, code_expires = NULL WHERE id = ?', user.id, (typeof name === 'string' && name.trim().slice(0, 40)) || 'Фоторамка', frame.id);
      return json({ id: frame.id });
    }],
    ['DELETE', /^\/api\/frames\/([\w-]+)$/, (r, id) => { if (!run('DELETE FROM frames WHERE id = ? AND user_id = ?', id, person(r).id).changes) throw new Fail(404, 'frame'); return json({}); }],
    ['POST', /^\/api\/frames\/([\w-]+)\/pick$/, async (r, id) => {
      const user = person(r);
      ownFrame(r, id);
      const { album } = (await body(r) ?? {}) as { album?: unknown };
      if (album !== undefined && !(typeof album === 'string' && shelf.has(id, album))) throw new Fail(404, 'album');
      const session = await google.startPick(await access(user.id));
      const pick = newId();
      together(() => {
        // Брошенные выборы: Google закроет их сеансы сам.
        run("DELETE FROM picks WHERE frame_id = ? AND state <> 'ready'", id);
        run("INSERT INTO picks (id, frame_id, session, state, created) VALUES (?, ?, ?, 'open', ?)", pick, id, session.id, now());
        if (typeof album === 'string') run('INSERT INTO pick_albums VALUES (?, ?)', pick, album);
      });
      return json({ id: pick, pickerUri: session.pickerUri });
    }],
    ['GET', /^\/api\/frames\/([\w-]+)\/library$/, (r, id, url) => json(shelf.look(ownFrame(r, id), Number(url.searchParams.get('rev') ?? -1)))],
    ['GET', /^\/api\/frames\/([\w-]+)\/media\/([^/]+)$/, (r, id, _, media) => {
      const preview = shelf.preview(ownFrame(r, id), media);
      if (!preview) throw new Fail(404, 'preview');
      return new Response(preview as BodyInit, { headers: { 'content-type': 'image/jpeg', 'cache-control': 'private, max-age=86400' } });
    }],
    ['POST', /^\/api\/frames\/([\w-]+)\/albums\/([^/]+)$/, async (r, id, _, album) => { const op = await body(r); together(() => shelf.edit(ownFrame(r, id), album, op)); return json({}); }],
    ['DELETE', /^\/api\/frames\/([\w-]+)\/albums\/([^/]+)$/, (r, id, _, album) => { shelf.remove(ownFrame(r, id), album); return json({}); }],
    ['POST', /^\/api\/frames\/([\w-]+)\/board$/, async (r, id) => { const places = await body(r); together(() => shelf.move(ownFrame(r, id), places)); return json({}); }],
    ['GET', /^\/api\/picks\/([\w-]+)$/, async (r, id) => {
      const pick = get<Pick>(`${PICK} WHERE p.id = ? AND f.user_id = ?`, id, person(r).id);
      if (!pick) throw new Fail(404, 'pick');
      await refresh(pick);
      const { state, total, left } = get<Pick>('SELECT * FROM picks WHERE id = ?', id)!;
      return json({ state, total, left });
    }],

    // Рамка
    ['POST', /^\/api\/frame$/, () => {
      run('DELETE FROM frames WHERE user_id IS NULL AND seen < ?', now() - 60 * MINUTE);
      if (get<{ n: number }>('SELECT count(*) n FROM frames WHERE user_id IS NULL')!.n >= MAX_NEW_FRAMES) throw new Fail(429, 'frames');
      const token = secret();
      const { code, expires } = newCode();
      run('INSERT INTO frames VALUES (?, ?, NULL, ?, ?, ?, ?)', newId(), hash(token), 'Фоторамка', code, expires, now());
      return json({ token, code, expiresAt: new Date(expires).toISOString() });
    }],
    ['GET', /^\/api\/frame$/, r => {
      const f = frameOf(r);
      if (!f.user_id) return json({ bound: false });
      return json({ bound: true, name: f.name, owner: get<User>('SELECT * FROM users WHERE id = ?', f.user_id)!.name });
    }],
    ['DELETE', /^\/api\/frame$/, r => { run('DELETE FROM frames WHERE id = ?', frameOf(r).id); return json({}); }],
    ['POST', /^\/api\/frame\/code$/, r => {
      const f = frameOf(r);
      if (f.user_id) throw new Fail(409, 'bound');
      const { code, expires } = newCode();
      run('UPDATE frames SET code = ?, code_expires = ? WHERE id = ?', code, expires, f.id);
      return json({ code, expiresAt: new Date(expires).toISOString() });
    }],
    ['GET', /^\/api\/frame\/items$/, async r => {
      const f = frameOf(r);
      for (const pick of all<Pick>(`${PICK} WHERE p.frame_id = ? AND p.state = 'open'`, f.id)) {
        try { await refresh(pick); } catch (e) { if (!(e instanceof NeedsConsent)) console.error(e); }
      }
      const items = all<Item>('SELECT i.* FROM items i JOIN picks p ON p.id = i.pick_id WHERE p.frame_id = ? ORDER BY p.created, i.position', f.id);
      return json({ items: items.map(i => ({ id: i.id, kind: i.kind, name: i.name, takenAt: i.taken })) });
    }],
    ['GET', /^\/api\/frame\/items\/([\w-]+)\/file$/, (r, id) => file(...itemOf(r, id))],
    ['DELETE', /^\/api\/frame\/items\/([\w-]+)$/, async (r, id, url) => { await done(...itemOf(r, id), url.searchParams.get('media')); return json({}); }],
    ['GET', /^\/api\/frame\/library$/, r => json({ items: shelf.versions(boundFrame(r)) })],
    ['DELETE', /^\/api\/frame\/library$/, r => { const f = boundFrame(r); together(() => shelf.hide(f)); return json({}); }],
    ['POST', /^\/api\/frame\/library\/gone$/, async r => { const list = await body(r); together(() => shelf.drop(boundFrame(r), list)); return json({}); }],
    ['PUT', /^\/api\/frame\/library\/([^/]+)$/, async (r, id) => { const photo = await body(r); together(() => shelf.put(boundFrame(r), id, photo)); return json({}); }],
    ['POST', /^\/api\/frame\/albums$/, async r => { const news = await body(r); const f = boundFrame(r); let out = {}; together(() => { out = shelf.exchange(f, news); }); return json(out); }],
  ];
  const itemOf = (r: Request, id: string): [Item, Pick] => {
    const frame = frameOf(r);
    const item = get<Item>('SELECT * FROM items WHERE id = ?', id);
    const pick = item && get<Pick>(`${PICK} WHERE p.id = ? AND p.frame_id = ?`, item.pick_id, frame.id);
    if (!item || !pick) throw new Fail(404, 'item');
    return [item, pick];
  };

  const answer = async (r: Request, url: URL) => {
    for (const [method, path, handler] of routes) {
      const m = method === r.method && path.exec(url.pathname);
      if (!m) continue;
      try { return await handler(r, m[1] && decodeURIComponent(m[1]), url, m[2] && decodeURIComponent(m[2])); } catch (e) {
        if (e instanceof Bad || e instanceof URIError) return json({ problem: e.message }, 400);
        if (e instanceof Fail) return json({ problem: e.message }, e.status);
        if (e instanceof NeedsConsent) return json({ problem: 'consent' }, 409);
        console.error(e);
        return json({ problem: 'server' }, 502);
      }
    }
    return json({ problem: 'path' }, 404);
  };

  return async r => {
    const url = new URL(r.url);
    const origin = r.headers.get('origin');
    // Рамка с другого сайта ходит с ключом, а не с кукой, поэтому открыты только её адреса.
    const guest = origin && frameOrigins.includes(origin) && /^\/api\/(frame(\/|$)|health$)/.test(url.pathname);
    const out = r.method === 'OPTIONS' ? new Response(null, { status: 204 }) : await answer(r, url);
    if (guest) {
      out.headers.set('access-control-allow-origin', origin);
      out.headers.set('access-control-allow-methods', 'GET, POST, PUT, DELETE');
      out.headers.set('access-control-allow-headers', 'authorization');
      out.headers.set('vary', 'origin');
    }
    return out;
  };
}

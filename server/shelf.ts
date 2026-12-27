import type { Db } from './db.ts';
import { applyOp, type AlbumOp, type ShelfAlbum } from './ops.ts';

/** Запрос составлен неправильно. */
export class Bad extends Error {}

const MAX_PREVIEW = 150_000;
const MAX_ITEMS = 50_000;
const ID = /^[^\s/]{1,200}$/u;
const isId = (x: unknown): x is string => typeof x === 'string' && x.length > 0 && x.length <= 200;
const ids = (x: unknown): string[] => { if (!Array.isArray(x) || x.length > MAX_ITEMS || !x.every(isId)) throw new Bad('ids'); return x; };
const text = (x: unknown): string | null => (typeof x === 'string' && x ? x.slice(0, 200) : null);
const isObject = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);

interface Row { id: string; data: string | null; at: number; rev: number }
interface Photo { id: string; kind: string; taken: string | null; place: string | null; country: string | null; folder: string | null; topics: string; has: number }

/** Что рамка показывает кабинету: превью, альбомы и их места на холсте. */
export function createShelf(db: Db, now: () => number) {
  const run = (sql: string, ...a: (string | number | null | Uint8Array)[]) => db.prepare(sql).run(...a);
  const all = <T>(sql: string, ...a: (string | number)[]) => db.prepare(sql).all(...a) as T[];
  const get = <T>(sql: string, ...a: (string | number)[]) => db.prepare(sql).get(...a) as T | undefined;
  const state = (frame: string) => get<{ rev: number; shared: number }>('SELECT rev, shared FROM shelves WHERE frame_id = ?', frame);
  const bump = (frame: string, shared?: boolean): number => {
    run('INSERT INTO shelves VALUES (?, 1, ?) ON CONFLICT (frame_id) DO UPDATE SET rev = rev + 1, shared = coalesce(?, shared)', frame, Number(shared ?? true), shared === undefined ? null : Number(shared));
    return state(frame)!.rev;
  };
  const share = (frame: string) => { if (!state(frame)?.shared) bump(frame, true); };
  const row = (frame: string, id: string) => get<Row>('SELECT * FROM albums WHERE frame_id = ? AND id = ?', frame, id);
  const write = (frame: string, id: string, album: ShelfAlbum | null, at: number) =>
    run('INSERT INTO albums VALUES (?, ?, ?, ?, ?) ON CONFLICT (frame_id, id) DO UPDATE SET data = excluded.data, at = excluded.at, rev = excluded.rev', frame, id, album && JSON.stringify(album), at, bump(frame));
  const open = (r: Row) => ({ id: r.id, changedAt: new Date(r.at).toISOString(), ...JSON.parse(r.data!) as ShelfAlbum });

  return {
    versions(frame: string) {
      share(frame);
      return Object.fromEntries(all<{ id: string; v: string }>('SELECT id, v FROM library WHERE frame_id = ?', frame).map(x => [x.id, x.v]));
    },
    put(frame: string, id: string, p: unknown) {
      if (!ID.test(id) || !isObject(p) || typeof p.v !== 'string' || (p.kind !== 'photo' && p.kind !== 'video')) throw new Bad('photo');
      const preview = typeof p.preview === 'string' ? Buffer.from(p.preview, 'base64') : null;
      if (preview && preview.length > MAX_PREVIEW) throw new Bad('preview');
      const topics = Array.isArray(p.topics) ? p.topics.filter(x => typeof x === 'string').slice(0, 50) : [];
      if (get<{ n: number }>('SELECT count(*) n FROM library WHERE frame_id = ?', frame)!.n >= MAX_ITEMS) throw new Bad('full');
      run('INSERT OR REPLACE INTO library VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)', frame, id, p.v.slice(0, 100), p.kind, text(p.takenAt), text(p.place), text(p.country), text(p.folder), JSON.stringify(topics), preview);
      bump(frame, true);
    },
    drop(frame: string, list: unknown) {
      for (const id of ids(isObject(list) ? list.ids : null)) { run('DELETE FROM library WHERE frame_id = ? AND id = ?', frame, id); run('DELETE FROM board WHERE frame_id = ? AND item = ?', frame, `photo:${id}`); }
      bump(frame);
    },
    hide(frame: string) {
      for (const table of ['library', 'albums', 'board']) run(`DELETE FROM ${table} WHERE frame_id = ?`, frame);
      bump(frame, false);
    },

    /** Обмен с рамкой: побеждает правка, сделанная позже. */
    exchange(frame: string, body: unknown) {
      if (!isObject(body) || !Array.isArray(body.albums)) throw new Bad('albums');
      share(frame);
      // Часы планшета могут отставать или спешить: переводим его время в наше.
      const shift = now() - (Date.parse(String(body.now)) || now());
      const when = (x: unknown) => { const t = Date.parse(String(x)); return Number.isNaN(t) ? 0 : Math.min(now(), t + shift); };
      const since = Number(body.since) || 0;
      const mine = new Set<string>(), refused = new Set<string>();
      const offer = (id: string, album: ShelfAlbum | null, at: number) => {
        const known = row(frame, id);
        if (known && known.at > at) return void refused.add(id);
        if (known || album) write(frame, id, album, at);
        mine.add(id);
      };
      for (const a of body.albums) {
        if (!isObject(a) || !isId(a.id) || typeof a.name !== 'string') throw new Bad('album');
        const { id, name, origin, asked, cover, ordered } = a;
        offer(id, applyOp({ name: '', mediaIds: ids(a.mediaIds), origin: text(origin) ?? 'hand', ...(text(asked) && { asked: text(asked)! }), ...(ordered === true && { ordered }) }, { name, ...(isId(cover) && { cover }) }), when(a.changedAt));
      }
      for (const g of Array.isArray(body.gone) ? body.gone : []) if (isObject(g) && isId(g.id)) offer(g.id, null, when(g.changedAt));
      const news = all<Row>('SELECT * FROM albums WHERE frame_id = ? ORDER BY rev', frame).filter(r => refused.has(r.id) || (r.rev > since && !mine.has(r.id)));
      return { rev: state(frame)!.rev, albums: news.filter(r => r.data).map(open), gone: news.filter(r => !r.data).map(r => r.id) };
    },

    has: (frame: string, album: string) => Boolean(row(frame, album)?.data),
    edit(frame: string, id: string, op: unknown) {
      if (!isId(id) || !isObject(op)) throw new Bad('op');
      const known = row(frame, id);
      const { name, cover } = op;
      if (!known?.data && !(typeof name === 'string' && name.trim())) throw new Bad('name');
      const clean: AlbumOp = { ...(typeof name === 'string' && { name }), ...(isId(cover) && { cover }) };
      for (const k of ['add', 'remove', 'order'] as const) if (op[k] !== undefined) clean[k] = ids(op[k]);
      write(frame, id, applyOp(known?.data ? JSON.parse(known.data) as ShelfAlbum : { name: '', mediaIds: [], origin: 'hand' }, clean), now());
    },
    remove(frame: string, id: string) { if (row(frame, id)?.data) write(frame, id, null, now()); run('DELETE FROM board WHERE frame_id = ? AND item = ?', frame, `album:${id}`); },
    /** Вместо места null: предмет убирают с холста. */
    move(frame: string, body: unknown) {
      if (!isObject(body) || !isObject(body.places)) throw new Bad('places');
      for (const [item, place] of Object.entries(body.places)) {
        if (!isId(item) || !/^(album|photo):/.test(item)) throw new Bad('item');
        if (place === null) { run('DELETE FROM board WHERE frame_id = ? AND item = ?', frame, item); continue; }
        if (!Array.isArray(place) || place.length !== 2) throw new Bad('place');
        const [x, y] = place.map((n: unknown) => { if (typeof n !== 'number' || !(Math.abs(n) < 1e5)) throw new Bad('place'); return Math.round(n); });
        run('INSERT OR REPLACE INTO board VALUES (?, ?, ?, ?)', frame, item, x, y);
      }
      bump(frame);
    },
    look(frame: string, rev: number) {
      const s = state(frame);
      if (s && s.rev === rev) return { rev };
      return {
        rev: s?.rev ?? 0, shared: s ? s.shared === 1 : null,
        media: all<Photo>('SELECT id, kind, taken, place, country, folder, topics, preview IS NOT NULL has FROM library WHERE frame_id = ? ORDER BY taken DESC', frame)
          .map(p => ({ id: p.id, kind: p.kind, takenAt: p.taken, place: p.place, country: p.country, folder: p.folder, topics: JSON.parse(p.topics) as string[], preview: p.has === 1 })),
        albums: all<Row>('SELECT * FROM albums WHERE frame_id = ? AND data IS NOT NULL ORDER BY rowid', frame).map(open),
        board: Object.fromEntries(all<{ item: string; x: number; y: number }>('SELECT item, x, y FROM board WHERE frame_id = ?', frame).map(b => [b.item, [b.x, b.y]])),
      };
    },
    preview: (frame: string, id: string) => get<{ preview: Uint8Array | null }>('SELECT preview FROM library WHERE frame_id = ? AND id = ?', frame, id)?.preview ?? null,
  };
}

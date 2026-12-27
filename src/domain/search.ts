import { day } from './dates';
import { parseQuery, type Filter, type QueryContext } from './query-ru';
import { newestFirst } from './selectors';
import type { Album, Media } from './types';

function inPeriod(m: Media, f: Filter): boolean {
  if (!f.from && !f.yearly) return true;
  if (!m.takenAt) return false;
  const d = day(m.takenAt);
  if (f.from && f.to) return d >= f.from && d <= f.to;
  const { from, to } = f.yearly!;
  const md = d.slice(5);
  return from <= to ? md >= from && md <= to : md >= from || md <= to;
}

export function applyFilter(media: Media[], albums: Album[], f: Filter): Media[] {
  const base = media.filter(m => inPeriod(m, f) && (!f.personIds.length || f.personIds.some(id => m.personIds.includes(id))));
  const inAlbums = new Set(albums.filter(a => f.albumIds.includes(a.id)).flatMap(a => a.mediaIds));
  const subjects = [
    f.places.length ? (m: Media) => [m.place, m.country].some(p => p !== undefined && f.places.includes(p)) : null,
    f.topics.length ? (m: Media) => m.topics.some(t => f.topics.includes(t)) : null,
    f.albumIds.length ? (m: Media) => inAlbums.has(m.id) : null,
  ].filter(x => x !== null);
  if (!subjects.length) return newestFirst(base);
  // «Свадьба» может быть и темой, и папкой с флешки: если вместе не совпало, хватит одного.
  const all = base.filter(m => subjects.every(test => test(m)));
  return newestFirst(all.length ? all : base.filter(m => subjects.some(test => test(m))));
}

/** До трёх разных запросов, каждый из которых точно что-то найдёт. */
export function suggestQueries(ctx: QueryContext, media: Media[]): string[] {
  const names = ctx.people.flatMap(p => (p.name ? [p.name] : []));
  const years = [...new Set(media.flatMap(m => (m.takenAt ? [`${day(m.takenAt).slice(0, 4)} год`] : [])))];
  const kinds = [names, ctx.topics, ctx.places, ctx.albums.map(a => a.name), ['летом', 'зимой'], years];
  // По одному из каждого вида, затем остальные: подсказки получаются разными.
  const ordered = [...kinds.flatMap(k => k.slice(0, 1)), ...kinds.flatMap(k => k.slice(1))];
  const works = (q: string) => {
    const f = parseQuery(q, ctx);
    return f !== null && applyFilter(media, ctx.albums, f).length > 0;
  };
  return [...new Set(ordered)].filter(works).slice(0, 3);
}

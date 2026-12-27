import { useMemo, useState } from 'react';
import { parseQuery } from '../domain/query-ru';
import { applyFilter, suggestQueries } from '../domain/search';
import { dateAndPlace, newestFirst } from '../domain/selectors';
import type { Album as FrameAlbum, Media } from '../domain/types';
import { Icon } from '../frame/icons';
import { t } from '../text/ru';
import { previewUrl, type Photo, type Shelf } from './api';

const PAGE = 120;

/** Тот же вид, что у снимка на рамке: так поиск в кабинете и на рамке находит одно и то же. */
const asMedia = (p: Photo): Media => ({
  id: p.id, kind: p.kind, src: { type: 'blob', key: '' }, takenAt: p.takenAt, addedAt: '', place: p.place ?? undefined, country: p.country ?? undefined, folder: p.folder ?? undefined,
  topics: p.topics, personIds: [], source: '', hash: p.id, bytes: 0,
});
export const caption = (p: Photo) => dateAndPlace(asMedia(p), new Date().toISOString()) || t.library.photo;

export function Picture({ frame, photo }: { frame: string; photo: Photo }) {
  return <>
    {photo.preview ? <img src={previewUrl(frame, photo.id)} alt="" loading="lazy" draggable={false} /> : <span className="blank"><Icon name={photo.kind === 'video' ? 'play' : 'albums'} /></span>}
    {photo.kind === 'video' && photo.preview && <span className="film"><Icon name="play" /></span>}
  </>;
}

interface Props { frame: string; shelf: Shelf; chosen: Set<string>; onToggle: (id: string) => void; onAddAll?: (ids: string[]) => void }

export function Finder({ frame, shelf, chosen, onToggle, onAddAll }: Props) {
  const [text, setText] = useState('');
  const [limit, setLimit] = useState(PAGE);
  const { media, albums } = shelf;
  const known = useMemo(() => {
    const list = newestFirst(media.map(asMedia));
    const named = albums.map(a => ({ ...a, origin: 'hand' })) as FrameAlbum[];
    const unique = (xs: string[]) => [...new Set(xs)];
    const ctx = { people: [], places: unique([...list.flatMap(m => m.place ?? []), ...list.flatMap(m => m.country ?? [])]), topics: unique(list.flatMap(m => m.topics)), albums: named, now: new Date().toISOString() };
    return { list, named, ctx, photos: new Map(media.map(p => [p.id, p])), hints: suggestQueries(ctx, list) };
  }, [media, albums]);
  const found = useMemo(() => {
    if (!text.trim()) return known.list;
    const filter = parseQuery(text, known.ctx);
    return filter ? applyFilter(known.list, known.named, filter) : [];
  }, [text, known]);
  const search = (q: string) => { setText(q); setLimit(PAGE); };
  const fresh = found.filter(m => !chosen.has(m.id)).map(m => m.id);

  return (
    <div className="finder">
      <label className="search"><Icon name="search" /><input type="search" aria-label={t.cabinet.search} placeholder={t.ask.example} value={text} maxLength={200} onChange={e => search(e.target.value)} /></label>
      <div className="line hints">
        {!text && known.hints.map(h => <button key={h} className="chip" onClick={() => search(h)}>{h}</button>)}
        {text.trim() && found.length > 0 && <span className="quiet" role="status">{t.ask.found(found.length)}</span>}
        {text.trim() && onAddAll && fresh.length > 0 && <button className="chip" onClick={() => onAddAll(fresh)}>{t.cabinet.addAll(fresh.length)}</button>}
      </div>
      {found.length === 0 && <p className="nothing">{media.length ? t.ask.nothing : t.cabinet.noPhotos}</p>}
      <div className="wall">
        {found.slice(0, limit).map(m => {
          const photo = known.photos.get(m.id)!;
          return <button key={m.id} className="shot" data-testid="found" data-id={m.id} aria-pressed={chosen.has(m.id)} aria-label={caption(photo)} title={caption(photo)} onClick={() => onToggle(m.id)}><Picture frame={frame} photo={photo} /><span className="tick">{chosen.has(m.id) ? <Icon name="check" /> : <Icon name="plus" />}</span></button>;
        })}
      </div>
      {found.length > limit && <button onClick={() => setLimit(n => n + PAGE)}>{t.cabinet.more}</button>}
    </div>
  );
}

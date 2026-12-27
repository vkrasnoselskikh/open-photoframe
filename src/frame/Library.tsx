import { useState, type ReactNode } from 'react';
import { Face } from '../demo/Face';
import { MediaImage } from '../demo/MediaImage';
import { addDays } from '../domain/dates';
import { byDay, dateAndPlace, newestFirst, visibleMedia } from '../domain/selectors';
import type { Album, Id, Media } from '../domain/types';
import { useApp, useDispatch, useKiosk } from '../store/store';
import { t } from '../text/ru';
import { AddToAlbum, EditAlbum } from './AlbumDialogs';
import { ConfirmDelete } from './ConfirmDelete';
import { Icon } from './icons';
import { Lazy } from './Lazy';
import { Viewer } from './Viewer';

export type Tab = 'photos' | 'collections';
const SECTIONS = ['albums', 'people', 'places'] as const;
type Section = (typeof SECTIONS)[number];
/** Что открыто внутри подборок: раздел целиком или одна подборка. */
type Open = { kind: 'section'; id: Section } | { kind: 'album' | 'person' | 'place'; id: Id } | { kind: 'videos' | 'recent'; id: '' };
interface Card { open: Open; name: string; media: Media[]; face?: ReactNode; cover?: Media; ordered?: boolean }

const RECENT_DAYS = 30;

interface Props {
  /** Открыть сразу с выбором того, что удалить. */
  cleaning?: boolean;
  tab?: Tab; onTab?: (t: Tab) => void; onSearch?: () => void; onAdd?: () => void;
  onClose: () => void; onWatch: (title: string, media: Media[]) => void; onPlaying: (p: boolean) => void;
}

/** Устроено как Google Фото: лента по дням, подборки, внизу – переключатель и поиск. */
export function Library({ cleaning = false, tab: outerTab, onTab, onSearch, onAdd, onClose, onWatch, onPlaying }: Props) {
  const frame = useApp(s => s.frame);
  const now = useApp(s => s.world.now);
  const dispatch = useDispatch();
  const kiosk = useKiosk();
  const [innerTab, setInnerTab] = useState<Tab>('photos');
  const tab = outerTab ?? innerTab;
  const [path, setPath] = useState<Open[]>([]);
  const [picked, setPicked] = useState<Set<Id> | null>(cleaning ? new Set() : null);
  const [dialog, setDialog] = useState<'delete' | 'album' | 'edit' | null>(null);
  const [viewing, setViewing] = useState<Id | null>(null);

  const all = newestFirst(visibleMedia(frame, now));
  const greetingOf = (m: Media) => frame.greetings.find(g => g.mediaId === m.id);
  const albumCard = (a: Album): Card => { 
    const ids = new Set(a.mediaIds);
    const media = all.filter(m => ids.has(m.id));
    if (a.ordered) { const place = new Map(a.mediaIds.map((id, i) => [id, i])); media.sort((x, y) => place.get(x.id)! - place.get(y.id)!); }
    return { open: { kind: 'album', id: a.id }, name: a.name, media, cover: media.find(m => m.id === a.cover), ordered: a.ordered };
  };
  const cards: Record<Section, Card[]> = {
    albums: frame.albums.map(albumCard),
    people: frame.people.map(p => ({ open: { kind: 'person' as const, id: p.id }, name: p.name ?? t.common.whoIsIt, media: all.filter(m => m.personIds.includes(p.id)), face: <Face person={p} /> }))
      .sort((a, b) => Number(a.name === t.common.whoIsIt) - Number(b.name === t.common.whoIsIt) || b.media.length - a.media.length),
    places: [...new Set(all.flatMap(m => m.place ?? []))].map(place => ({ open: { kind: 'place' as const, id: place }, name: place, media: all.filter(m => m.place === place) }))
      .sort((a, b) => b.media.length - a.media.length),
  };
  for (const s of SECTIONS) cards[s] = cards[s].filter(c => c.media.length > 0);
  const since = addDays(now.slice(0, 10), -RECENT_DAYS);
  const other: Card[] = [
    { open: { kind: 'videos' as const, id: '' as const }, name: t.library.videos, media: all.filter(m => m.kind === 'video') },
    { open: { kind: 'recent' as const, id: '' as const }, name: t.library.recent, media: [...all].filter(m => m.addedAt >= since).sort((a, b) => b.addedAt.localeCompare(a.addedAt)) },
  ].filter(c => c.media.length > 0);
  const same = (a: Open, b: Open) => a.kind === b.kind && a.id === b.id;
  const cardOf = (o: Open) => [...cards.albums, ...cards.people, ...cards.places, ...other].find(c => same(c.open, o));

  // Опустевшая подборка закрывается сама.
  const open = path.findLast(o => o.kind === 'section' ? cards[o.id].length > 0 : cardOf(o));
  const section = open?.kind === 'section' ? open.id : null;
  const inside = open && !section ? cardOf(open) : undefined;
  const album = open?.kind === 'album' ? frame.albums.find(a => a.id === open.id) : undefined;
  const person = open?.kind === 'person' ? frame.people.find(p => p.id === open.id) : undefined;
  const enter = (o: Open) => setPath(open ? [...path.slice(0, path.indexOf(open) + 1), o] : [o]);
  const back = () => { if (picked && !cleaning) setPicked(null); else if (open) setPath(path.slice(0, path.indexOf(open))); else onClose(); };

  const list = inside?.media ?? all;
  const flat = !open && tab === 'photos' || inside !== undefined;
  const photos = list.filter(m => m.kind === 'photo');
  const chosen = picked ? list.filter(m => picked.has(m.id)) : [];
  const toggle = (id: Id) => setPicked(old => { const next = new Set(old); if (!next.delete(id)) next.add(id); return next; });
  const toggleDay = (items: Media[]) => setPicked(old => { const next = new Set(old); const full = items.every(m => next.has(m.id)); for (const m of items) if (full) next.delete(m.id); else next.add(m.id); return next; });
  const title = section ? t.library[section] : inside?.name ?? t.library.title;

  const tile = (m: Media) => {
    const greeting = greetingOf(m);
    return (
      <button key={m.id} className="tile" data-testid="tile" data-id={m.id} aria-label={greeting ? t.library.from(greeting.from) : m.kind === 'video' ? t.library.video : dateAndPlace(m, now) || t.library.photo} aria-pressed={picked ? picked.has(m.id) : undefined}
        onClick={() => (picked ? toggle(m.id) : setViewing(m.id))} onContextMenu={e => { e.preventDefault(); if (!picked) setPicked(new Set([m.id])); }}>
        {m.kind === 'video' && m.src.type === 'blob' ? <Icon name="play" /> : <Lazy><MediaImage media={m} /></Lazy>}
        {picked && <span className="pick">{picked.has(m.id) && <Icon name="check" />}</span>}
        {greeting && greeting.status !== 'seen' && <span className="badge">{t.library.isNew}</span>}
        {m.kind === 'video' && <span className="tile-label"><Icon name="play" /> {greeting && t.library.from(greeting.from)}</span>}
      </button>
    );
  };
  const folder = (c: Card) => {
    const cover = c.cover ?? c.media.find(m => m.kind === 'photo') ?? c.media[0];
    const under = c.media.find(m => m !== cover);
    return (
      <button key={c.open.id} className="collection album" onClick={() => enter(c.open)}>
        <span className="folder">
          {under && <span className="leaf under"><Lazy><MediaImage media={under} /></Lazy></span>}
          <span className="leaf"><Lazy><MediaImage media={cover} /></Lazy></span>
          <span className="flap"><span className="name">{c.name}</span> <small className="quiet">{t.library.count(c.media.length)}</small></span>
        </span>
      </button>
    );
  };
  const card = (c: Card) => (c.open.kind === 'album' ? folder(c) :
    <button key={`${c.open.kind}${c.open.id}`} className={c.face ? 'collection person' : 'collection'} onClick={() => enter(c.open)}>
      {c.face ?? <span className="cover"><Lazy><MediaImage media={c.cover ?? c.media.find(m => m.kind === 'photo') ?? c.media[0]} /></Lazy></span>}
      <span className="name">{c.name}</span> <small className="quiet">{t.library.count(c.media.length)}</small>
    </button>
  );
  const hints = { albums: t.library.albumsHint, people: kiosk ? t.library.peopleByHand : t.library.peopleHint, places: t.library.placesHint };
  const docked = !open && !picked && viewing === null;

  return (<>
    <section className={docked || picked ? 'page docked' : 'page'} key={open ? `${open.kind}${open.id}` : tab}>
      <header className="page-head">
        <button aria-label={picked && !cleaning ? t.common.cancel : t.common.back} onClick={back}><Icon name={picked && !cleaning ? 'close' : 'back'} /></button>
        <h1>{picked ? (chosen.length ? t.remove.chosen(chosen.length) : cleaning ? t.remove.choose : t.library.choose) : title}</h1><span className="grow" />
        {picked && <button onClick={() => setPicked(new Set(list.map(m => m.id)))}>{t.remove.all}</button>}
        {!picked && album && <button className="round" aria-label={t.library.editAlbum} onClick={() => setDialog('edit')}><Icon name="edit" /></button>}
        {!picked && flat && list.length > 0 && <button onClick={() => setPicked(new Set())}>{t.remove.select}</button>}
        {!picked && inside && photos.length > 0 && <button className="primary" onClick={() => onWatch(title, photos)}><Icon name="play" />{t.library.watchAll}</button>}
      </header>

      {person && !picked && <label className="name-line"><Face person={person} small /><input aria-label={t.settings.nameFor} placeholder={t.common.whoIsIt} value={person.name ?? ''} maxLength={40} onChange={e => dispatch({ type: 'namePerson', id: person.id, name: e.target.value })} /></label>}

      {flat && (list.length === 0 ? <div className="center"><p>{t.library.empty}</p></div>
        : open?.kind === 'recent' || inside?.ordered ? <div className="grid small">{list.map(tile)}</div>
        : <div className="days">{byDay(list, now).map(d => (
          <div className="day" key={d.id}>
            <div className="day-head">
              {picked && <button className="pick" aria-label={t.library.pickDay(d.date)} aria-pressed={d.items.every(m => picked.has(m.id))} onClick={() => toggleDay(d.items)}>{d.items.every(m => picked.has(m.id)) && <Icon name="check" />}</button>}
              <h2>{d.date}{d.places && <small className="quiet">{d.places}</small>}</h2>
            </div>
            <div className="day-tiles">{d.items.map(tile)}</div>
          </div>
        ))}</div>)}

      {section && <div className={section === 'people' ? 'people' : 'collections'}>{cards[section].map(card)}</div>}

      {!open && tab === 'collections' && <>
        {SECTIONS.map(s => (
          <div className="section" key={s}>
            {cards[s].length ? <><h2><button className="plain" onClick={() => enter({ kind: 'section', id: s })}>{t.library[s]}<Icon name="next" /></button></h2><div className="strip">{cards[s].map(card)}</div></>
              : <><h2>{t.library[s]}</h2><p className="quiet">{hints[s]}</p></>}
          </div>
        ))}
        {other.length > 0 && <div className="section"><h2>{t.library.other}</h2><div className="rows">
          {other.map(c => <button key={c.open.kind} className="line" onClick={() => enter(c.open)}><span className="line-icon"><Icon name={c.open.kind === 'videos' ? 'play' : 'plus'} /></span><span className="grow">{c.name}</span><span className="quiet">{c.media.length}</span><Icon name="next" /></button>)}
        </div></div>}
      </>}

      {dialog === 'delete' && <ConfirmDelete media={chosen} onDelete={() => setPicked(cleaning ? new Set() : null)} onClose={() => setDialog(null)} />}
      {dialog === 'album' && <AddToAlbum ids={chosen.map(m => m.id)} onDone={() => { setDialog(null); setPicked(null); }} onClose={() => setDialog(null)} />}
      {dialog === 'edit' && album && <EditAlbum album={album} onClose={() => setDialog(null)} />}
      {viewing && <Viewer media={list} startId={viewing} onClose={() => setViewing(null)} onPlaying={onPlaying} />}
    </section>

    {docked && !cleaning && <nav className="dock">
      <div className="pill" role="tablist">{(['photos', 'collections'] as const).map(id => <button key={id} role="tab" aria-selected={tab === id} onClick={() => { setInnerTab(id); onTab?.(id); }}>{t.library.tabs[id]}</button>)}</div>
      {onAdd && <button className="round" aria-label={t.library.add} onClick={onAdd}><Icon name="plus" /></button>}
      {onSearch && <button className="round" aria-label={t.library.search} onClick={onSearch}><Icon name="search" /></button>}
    </nav>}
    {picked && dialog === null && <div className="dock"><div className="pill">
      {!cleaning && <button disabled={!chosen.length} onClick={() => setDialog('album')}><Icon name="albums" />{t.library.toAlbum}</button>}
      {!cleaning && album && <button disabled={!chosen.length} onClick={() => { const gone = new Set(chosen.map(m => m.id)); dispatch({ type: 'saveAlbum', album: { ...album, mediaIds: album.mediaIds.filter(id => !gone.has(id)) } }); setPicked(null); }}><Icon name="close" />{t.library.fromAlbum}</button>}
      <button disabled={!chosen.length} onClick={() => setDialog('delete')}><Icon name="trash" />{t.remove.yes}</button>
    </div></div>}
  </>);
}

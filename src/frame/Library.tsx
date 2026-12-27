import { useState } from 'react';
import { Face } from '../demo/Face';
import { MediaImage } from '../demo/MediaImage';
import { newestFirst, visibleMedia, visibleVideos } from '../domain/selectors';
import type { Id, Media } from '../domain/types';
import { useApp, useDispatch, useKiosk } from '../store/store';
import { t } from '../text/ru';
import { ConfirmDelete } from './ConfirmDelete';
import { Icon } from './icons';
import { Lazy } from './Lazy';
import { Viewer } from './Viewer';

type Tab = 'photos' | 'people' | 'albums' | 'videos';
interface Props { cleaning?: boolean; onClose: () => void; onWatch: (title: string, media: Media[]) => void; onPlaying: (p: boolean) => void }

/** cleaning – открыть сразу с выбором того, что удалить. */
export function Library({ cleaning = false, onClose, onWatch, onPlaying }: Props) {
  const frame = useApp(s => s.frame);
  const now = useApp(s => s.world.now);
  const kiosk = useKiosk();
  const dispatch = useDispatch();
  const [tab, setTab] = useState<Tab>(() => (frame.media.length && frame.media.every(m => m.kind === 'video') ? 'videos' : 'photos'));
  const [picked, setPicked] = useState<Set<Id> | null>(cleaning ? new Set() : null);
  const [deleting, setDeleting] = useState(false);
  const [entered, setOpened] = useState<{ kind: 'person' | 'album'; id: Id } | null>(null);
  const [viewing, setViewing] = useState<Id | null>(null);

  const all = visibleMedia(frame, now);
  const videos = visibleVideos(frame, now);
  const everything = newestFirst(all.filter(m => m.kind === 'photo'));
  const byPerson = (id: Id) => newestFirst(all.filter(m => m.personIds.includes(id)));
  const byAlbum = (id: Id) => { const ids = new Set(frame.albums.find(a => a.id === id)?.mediaIds); return newestFirst(all.filter(m => ids.has(m.id))); };
  const greetingOf = (m: Media) => frame.greetings.find(g => g.mediaId === m.id);
  const albums = frame.albums.filter(a => byAlbum(a.id).length > 0);
  const people = frame.people.filter(p => byPerson(p.id).length > 0).sort((a, b) => Number(!a.name) - Number(!b.name) || byPerson(b.id).length - byPerson(a.id).length);

  // Если внутри всё удалили, возвращаемся к списку.
  const opened = entered && (entered.kind === 'person' ? byPerson : byAlbum)(entered.id).length ? entered : null;
  const list = opened?.kind === 'person' ? byPerson(opened.id) : opened ? byAlbum(opened.id) : tab === 'photos' ? everything : videos;
  const person = opened?.kind === 'person' ? frame.people.find(p => p.id === opened.id) : undefined;
  const title = opened?.kind === 'person' ? person?.name ?? t.common.whoIsIt
    : opened ? frame.albums.find(a => a.id === opened.id)?.name ?? '' : t.library.title;
  const photos = list.filter(m => m.kind === 'photo');
  const flat = opened !== null || tab === 'photos' || tab === 'videos';
  const chosen = picked ? list.filter(m => picked.has(m.id)) : [];
  const toggle = (id: Id) => setPicked(old => { const next = new Set(old); if (!next.delete(id)) next.add(id); return next; });

  const tile = (m: Media) => {
    const greeting = greetingOf(m);
    return (
      <button key={m.id} className="tile" data-testid="tile" aria-label={greeting ? t.library.from(greeting.from) : m.kind === 'video' ? t.library.video : m.place ?? t.library.allPhotos} aria-pressed={picked ? picked.has(m.id) : undefined} onClick={() => (picked ? toggle(m.id) : setViewing(m.id))}>
        {m.kind === 'video' && m.src.type === 'blob' ? <Icon name="play" /> : <Lazy><MediaImage media={m} /></Lazy>}
        {picked && <span className="pick">{picked.has(m.id) && <Icon name="check" />}</span>}
        {greeting && greeting.status !== 'seen' && <span className="badge">{t.library.isNew}</span>}
        {m.kind === 'video' && <span className="tile-label"><Icon name="play" /> {greeting ? t.library.from(greeting.from) : t.library.video}</span>}
      </button>
    );
  };

  return (
    <section className="page">
      <header className="page-head">
        <button aria-label={t.common.back} onClick={() => { if (picked && !cleaning) setPicked(null); else if (opened) setOpened(null); else onClose(); }}><Icon name="back" /></button>
        <h1>{picked ? (chosen.length ? t.remove.chosen(chosen.length) : t.remove.choose) : title}</h1><span className="grow" />
        {picked && flat && <>
          <button onClick={() => setPicked(new Set(list.map(m => m.id)))}>{t.remove.all}</button>
          <button className="danger" disabled={!chosen.length} onClick={() => setDeleting(true)}><Icon name="trash" />{t.remove.yes}</button>
          <button onClick={() => { setPicked(null); if (cleaning) onClose(); }}>{t.common.cancel}</button>
        </>}
        {!picked && flat && list.length > 0 && <button onClick={() => setPicked(new Set())}>{t.remove.select}</button>}
        {picked && !cleaning ? null : opened
          ? !picked && photos.length > 0 && <button className="primary" onClick={() => onWatch(title, photos)}><Icon name="play" />{t.library.watchAll}</button>
          : <div className="tabs" role="tablist">{(['photos', 'people', 'albums', 'videos'] as const).map(id => <button key={id} role="tab" aria-selected={tab === id} onClick={() => setTab(id)}>{t.library[id]}</button>)}</div>}
      </header>

      {person && !picked && <label className="name-line"><Face person={person} small /><input aria-label={t.settings.nameFor} placeholder={t.common.whoIsIt} value={person.name ?? ''} maxLength={40} onChange={e => dispatch({ type: 'namePerson', id: person.id, name: e.target.value })} /></label>}
      {opened && <div className="grid">{list.map(tile)}</div>}
      {!opened && tab === 'photos' && (everything.length ? <div className="grid">{everything.map(tile)}</div> : <div className="center"><p>{t.library.empty}</p></div>)}
      {!opened && tab === 'people' && (people.length
        ? <div className="people">{people.map(p => <button key={p.id} className="person" onClick={() => setOpened({ kind: 'person', id: p.id })}><Face person={p} />{p.name ?? t.common.whoIsIt} <small className="quiet">{t.library.count(byPerson(p.id).length)}</small></button>)}</div>
        : <div className="center"><p>{kiosk ? t.library.peopleByHand : t.library.peopleHint}</p></div>)}
      {!opened && tab === 'albums' && (albums.length
        ? <div className="grid">{albums.map(a => { const items = byAlbum(a.id); return <button key={a.id} className="tile" onClick={() => setOpened({ kind: 'album', id: a.id })}>{items[0] && <MediaImage media={items[0]} />}<span className="tile-label">{a.name} <small>{t.library.count(items.length)}</small></span></button>; })}</div>
        : <div className="center"><p>{t.library.empty}</p></div>)}
      {!opened && tab === 'videos' && (videos.length ? <div className="grid">{videos.map(tile)}</div> : <div className="center"><p>{t.library.empty}</p></div>)}

      {deleting && <ConfirmDelete media={chosen} onDelete={() => setPicked(cleaning ? new Set() : null)} onClose={() => setDeleting(false)} />}
      {viewing && <Viewer media={list} startId={viewing} onClose={() => setViewing(null)} onPlaying={onPlaying} />}
    </section>
  );
}

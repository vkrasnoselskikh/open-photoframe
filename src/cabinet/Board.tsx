import { useEffect, useRef, useState, type CSSProperties, type PointerEvent, type ReactNode } from 'react';
import { relativeDay } from '../domain/selectors';
import { Icon } from '../frame/icons';
import { t } from '../text/ru';
import { api, type Album, type Frame, type Me, type Photo, type Shelf } from './api';
import { coverOf, pagesOf } from './album';
import { Editor } from './Editor';
import { caption, Finder, Picture } from './Finder';
import { Confirm, Modal } from './Modal';
import { PickStatus, usePick } from './usePick';
import { useShelf } from './useShelf';

/** Рамка выходит на связь раз в минуту. */
const ONLINE_MS = 3 * 60_000;
/** Меньший сдвиг – дрожание руки при нажатии. */
const STILL = 5;
const STEP_X = 250, STEP_Y = 280, LEFT = 48, TOP = 104;
type Place = [number, number];

/** Новые папки встают на первое свободное место сетки. */
function arrange(shelf: Shelf, items: string[], width: number): Map<string, Place> {
  const places = new Map<string, Place>();
  for (const id of items) if (shelf.board[id]) places.set(id, shelf.board[id]);
  const columns = Math.max(2, Math.floor((width - LEFT) / STEP_X));
  let n = 0;
  for (const id of items) {
    if (places.has(id)) continue;
    for (;; n++) {
      const spot: Place = [LEFT + (n % columns) * STEP_X, TOP + Math.floor(n / columns) * STEP_Y];
      if (![...places.values()].some(([x, y]) => Math.abs(x - spot[0]) < STEP_X - 40 && Math.abs(y - spot[1]) < STEP_Y - 40)) { places.set(id, spot); break; }
    }
  }
  return places;
}

interface Props { me: Me; frame: Frame; frames: Frame[]; onFrame: (id: string) => void; onAddFrame: () => void; onLogout: () => void; onChange: () => Promise<void> }

export function Board({ me, frame, frames, onFrame, onAddFrame, onLogout, onChange }: Props) {
  const { shelf, failed, edit, remove, move } = useShelf(frame.id);
  const picking = usePick(frame, onChange);
  const [menu, setMenu] = useState<'frame' | 'add' | null>(null);
  const [dialog, setDialog] = useState<'album' | 'photo' | 'unbind' | null>(null);
  const [open, setOpen] = useState<{ id: string; from: DOMRect | null } | null>(null);
  const [viewing, setViewing] = useState<string | null>(null);
  const [pan, setPan] = useState<Place>([0, 0]);
  const [problem, setProblem] = useState(false);
  const [name, setName] = useState('');
  const grip = useRef<{ x: number; y: number; pan: Place } | null>(null);
  const online = Date.now() - Date.parse(frame.seenAt) < ONLINE_MS;

  // Папка не должна остаться под курсором, если меню закрывают щелчком мимо.
  useEffect(() => {
    if (!menu) return;
    const close = (e: Event) => { if (!(e.target as Element).closest?.('.menu, .menu-button')) setMenu(null); };
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') setMenu(null); };
    window.addEventListener('pointerdown', close); window.addEventListener('keydown', key);
    return () => { window.removeEventListener('pointerdown', close); window.removeEventListener('keydown', key); };
  }, [menu]);

  const photos = new Map(shelf?.media.map(p => [p.id, p]));
  const pinned = Object.keys(shelf?.board ?? {}).flatMap(k => (k.startsWith('photo:') ? photos.get(k.slice(6)) ?? [] : []));
  const places = shelf ? arrange(shelf, [...shelf.albums.map(a => `album:${a.id}`), ...pinned.map(p => `photo:${p.id}`)], innerWidth) : new Map<string, Place>();
  const album = open && shelf?.albums.find(a => a.id === open.id);
  const seen = viewing && photos.get(viewing);
  // Вместе с передвинутой папкой запоминаем и остальные: иначе они переедут на освободившиеся места.
  const put = (item: string, place: Place | null) => move({ ...Object.fromEntries(places), [item]: place });
  const create = () => {
    const id = `hand-${crypto.randomUUID()}`;
    edit(id, { name: name.trim() }); setDialog(null); setName(''); setOpen({ id, from: null });
  };
  const spare = (): Place => { const n = pinned.length; return [Math.round(innerWidth / 2 - pan[0] - 90 + (n % 5) * 24), Math.round(innerHeight / 2 - pan[1] - 90 + (n % 5) * 24)]; };
  const unbind = async () => { setDialog(null); try { await api(`/frames/${frame.id}`, 'DELETE'); await onChange(); } catch { setProblem(true); } };

  return (
    <div className="board" onWheel={e => { if (!open && !dialog) setPan(([x, y]) => [x - e.deltaX, y - e.deltaY]); }}
      onPointerDown={e => { if (e.target === e.currentTarget || (e.target as Element).classList.contains('field')) grip.current = { x: e.clientX, y: e.clientY, pan }; }}
      onPointerMove={e => { const g = grip.current; if (g) setPan([g.pan[0] + e.clientX - g.x, g.pan[1] + e.clientY - g.y]); }}
      onPointerUp={() => { grip.current = null; }} onPointerLeave={() => { grip.current = null; }}>
      <div className="field" style={{ '--px': `${pan[0]}px`, '--py': `${pan[1]}px` } as CSSProperties}>
        {shelf?.albums.map(a => <Movable key={a.id} place={places.get(`album:${a.id}`)!} onMove={p => put(`album:${a.id}`, p)} onOpen={from => setOpen({ id: a.id, from })} className={open?.id === a.id ? 'folder opened' : 'folder'} label={`${a.name}, ${t.library.count(a.mediaIds.filter(id => photos.has(id)).length)}`}><Folder frame={frame.id} album={a} photos={photos} /></Movable>)}
        {pinned.map(p => <Movable key={p.id} place={places.get(`photo:${p.id}`)!} onMove={to => put(`photo:${p.id}`, to)} onOpen={() => setViewing(p.id)} className="pinned" label={caption(p)}><Picture frame={frame.id} photo={p} /></Movable>)}
      </div>

      <div className="corner top-left">
        <button className="bar menu-button" aria-expanded={menu === 'frame'} onClick={() => setMenu(m => (m === 'frame' ? null : 'frame'))}><span className={online ? 'dot on' : 'dot'} />{frame.name}<span className="quiet">{online ? t.cabinet.online : t.cabinet.seen(relativeDay(frame.seenAt, new Date().toISOString()))}</span></button>
        {menu === 'frame' && <div className="menu">
          {frames.filter(f => f.id !== frame.id).map(f => <button key={f.id} onClick={() => onFrame(f.id)}>{f.name}</button>)}
          <button onClick={onAddFrame}>{t.cabinet.addFrame}</button>
          <button onClick={() => { setMenu(null); setDialog('unbind'); }}>{t.portal.unbind}</button>
          <button onClick={onLogout}>{t.portal.signOut} <span className="quiet">{me.name}</span></button>
        </div>}
      </div>
      <div className="corner notes">
        {(problem || (failed && !open)) && <p role="alert" className="note bad">{t.cabinet.offline}</p>}
        {shelf && shelf.shared === false && <p className="note">{t.cabinet.hidden}</p>}
        {shelf && shelf.shared === null && <p className="note">{t.cabinet.preparing}</p>}
        {!me.photos && <div className="note"><h2>{t.cabinet.accessTitle}</h2><p>{t.cabinet.accessText}</p><a className="button main" href="/auth/google?photos=1">{t.cabinet.access}</a></div>}
        {!open && <PickStatus picking={picking} online={online} />}
      </div>
      <div className="corner bottom-right">
        <button className="bar" aria-label={t.cabinet.center} onClick={() => setPan([0, 0])}><Icon name="home" /></button>
        {me.photos && <button className="bar" onClick={() => void picking.choose()}><Icon name="cloud" />{t.cabinet.add}</button>}
        {shelf?.shared && <button className="bar menu-button" aria-label={t.cabinet.addToBoard} aria-expanded={menu === 'add'} onClick={() => setMenu(m => (m === 'add' ? null : 'add'))}><Icon name="plus" /></button>}
        {menu === 'add' && <div className="menu up">
          <button onClick={() => { setMenu(null); setDialog('album'); }}>{t.cabinet.newAlbum}</button>
          <button onClick={() => { setMenu(null); setDialog('photo'); }}>{t.cabinet.pinPhoto}</button>
        </div>}
      </div>

      {shelf && album && <Editor key={album.id} frame={frame.id} shelf={shelf} album={album} from={open.from} onClose={() => setOpen(null)} onEdit={op => edit(album.id, op)} onRemove={() => { setOpen(null); remove(album.id); }} onGoogle={me.photos ? () => void picking.choose(album.id) : null} />}
      {open && <div className="over"><PickStatus picking={picking} online={online} />{failed && <p role="alert" className="note bad">{t.cabinet.offline}</p>}</div>}
      {dialog === 'album' && <Modal title={t.cabinet.newAlbum} onClose={() => setDialog(null)}><form onSubmit={e => { e.preventDefault(); if (name.trim()) create(); }}><input aria-label={t.ask.albumName} placeholder={t.cabinet.albumExample} value={name} maxLength={60} onChange={e => setName(e.target.value)} /><div className="line"><button type="submit" className="main" disabled={!name.trim()}>{t.library.create}</button><button type="button" onClick={() => setDialog(null)}>{t.common.cancel}</button></div></form></Modal>}
      {dialog === 'photo' && shelf && <Modal wide title={t.cabinet.pinPhoto} onClose={() => setDialog(null)}><Finder frame={frame.id} shelf={shelf} chosen={new Set(pinned.map(p => p.id))} onToggle={id => put(`photo:${id}`, shelf.board[`photo:${id}`] ? null : spare())} /><button className="main" onClick={() => setDialog(null)}>{t.common.done}</button></Modal>}
      {dialog === 'unbind' && <Confirm title={t.portal.unbindTitle} text={t.cabinet.unbindText} action={t.portal.unbind} onAction={() => void unbind()} onClose={() => setDialog(null)} />}
      {seen && <Modal title={caption(seen)} onClose={() => setViewing(null)}><div className="large"><Picture frame={frame.id} photo={seen} /></div><div className="line"><button onClick={() => { put(`photo:${seen.id}`, null); setViewing(null); }}>{t.cabinet.unpin}</button><button className="main" onClick={() => setViewing(null)}>{t.common.close}</button></div></Modal>}
    </div>
  );
}

/** Предмет на холсте: тащится мышью или пальцем, нажатие открывает. На телефоне холст становится сеткой и предметы стоят. */
function Movable({ place, onMove, onOpen, className, label, children }: { place: Place; onMove: (p: Place) => void; onOpen: (from: DOMRect) => void; className: string; label: string; children: ReactNode }) {
  const [shift, setShift] = useState<Place | null>(null);
  const grip = useRef<{ x: number; y: number } | null>(null);
  const moved = useRef(false);
  const by = (e: PointerEvent): Place => [e.clientX - grip.current!.x, e.clientY - grip.current!.y];
  const [x, y] = shift ? [place[0] + shift[0], place[1] + shift[1]] : place;
  return (
    <button className={shift ? `${className} held` : className} style={{ '--x': `${x}px`, '--y': `${y}px` } as CSSProperties} aria-label={label}
      onPointerDown={e => { moved.current = false; if (e.button === 0 && getComputedStyle(e.currentTarget).position === 'absolute') { grip.current = { x: e.clientX, y: e.clientY }; e.currentTarget.setPointerCapture(e.pointerId); } }}
      onPointerMove={e => { if (!grip.current) return; const d = by(e); if (moved.current || Math.hypot(...d) > STILL) { moved.current = true; setShift(d); } }}
      onPointerUp={e => { if (!grip.current) return; const d = by(e); grip.current = null; setShift(null); if (moved.current) onMove([Math.round(place[0] + d[0]), Math.round(place[1] + d[1])]); }}
      onPointerCancel={() => { grip.current = null; setShift(null); }}
      onClick={e => { if (!moved.current) onOpen(e.currentTarget.getBoundingClientRect()); moved.current = false; }}>
      {children}
    </button>
  );
}

function Folder({ frame, album, photos }: { frame: string; album: Album; photos: Map<string, Photo> }) {
  const inside = pagesOf(album, photos);
  const cover = coverOf(album, inside);
  const next = inside.find(p => p !== cover);
  return <>
    <span className="leaf back">{next && <Picture frame={frame} photo={next} />}</span>
    <span className="leaf">{cover && <Picture frame={frame} photo={cover} />}</span>
    <span className="flap"><span className="open"><Icon name="up" />{t.cabinet.open}</span><small>{t.library.count(inside.length)}</small><strong>{album.name}</strong></span>
  </>;
}

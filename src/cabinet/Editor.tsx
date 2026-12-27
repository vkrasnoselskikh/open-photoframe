import { useEffect, useRef, useState, type CSSProperties } from 'react';
import type { AlbumOp } from '../../server/ops';
import { Icon } from '../frame/icons';
import { t } from '../text/ru';
import type { Album, Shelf } from './api';
import { caption, Finder, Picture } from './Finder';
import { Confirm } from './Modal';

interface Props {
  frame: string; shelf: Shelf; album: Album;
  /** Откуда раскрывается: место папки на экране. */
  from: DOMRect | null;
  onEdit: (op: AlbumOp) => void; onRemove: () => void; onClose: () => void;
  /** null – Google Фото не подключено. */
  onGoogle: (() => void) | null;
}

/** Раскрытая папка: слева снимки альбома, справа поиск по всем фото рамки. */
export function Editor({ frame, shelf, album, from, onEdit, onRemove, onClose, onGoogle }: Props) {
  const [name, setName] = useState(album.name);
  const [picked, setPicked] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const dragged = useRef<string | null>(null);
  useEffect(() => { box.current!.focus(); }, []);
  useEffect(() => setName(album.name), [album.name]);

  const photos = new Map(shelf.media.map(p => [p.id, p]));
  const inside = album.mediaIds.filter(id => photos.has(id));
  // Без ручного порядка рамка показывает от новых к старым: здесь так же.
  const pages = album.ordered ? inside : [...inside].sort((a, b) => (photos.get(b)!.takenAt ?? '').localeCompare(photos.get(a)!.takenAt ?? ''));
  const at = picked ? pages.indexOf(picked) : -1;
  const chosen = at >= 0 ? picked! : null;
  const cover = album.cover ?? pages[0];

  const place = (id: string, to: number) => { const order = pages.filter(x => x !== id); order.splice(to, 0, id); onEdit({ order }); };
  const rename = () => { if (name.trim() && name.trim() !== album.name) onEdit({ name: name.trim() }); else setName(album.name); };
  const style = from ? { '--t': `${from.top}px`, '--l': `${from.left}px`, '--r': `${innerWidth - from.right}px`, '--b': `${innerHeight - from.bottom}px` } as CSSProperties : undefined;

  return (
    <div ref={box} tabIndex={-1} className="editor" style={style} role="dialog" aria-modal="true" aria-label={album.name} onKeyDown={e => { if (e.key === 'Escape') { if (chosen) setPicked(null); else onClose(); } }}>
      <header>
        <button className="round" aria-label={t.cabinet.toBoard} onClick={onClose}><Icon name="back" /></button>
        <input className="title" aria-label={t.ask.albumName} value={name} maxLength={60} onChange={e => setName(e.target.value)} onBlur={rename} onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); }} />
        <span className="quiet count">{t.library.count(pages.length)}</span>
        <button className="round" aria-label={t.cabinet.removeAlbum} onClick={() => setAsking(true)}><Icon name="trash" /></button>
      </header>
      <section className="sheet" aria-label={t.cabinet.inAlbum}>
        {pages.length === 0 && <p className="nothing">{t.cabinet.emptyAlbum}</p>}
        <div className="wall big">
          {pages.map((id, i) => (
            <button key={id} className="shot" data-testid="page" data-id={id} aria-pressed={id === chosen} aria-label={caption(photos.get(id)!)} draggable
              onClick={() => setPicked(id === chosen ? null : id)}
              onDragStart={() => { dragged.current = id; }} onDragOver={e => { if (dragged.current) e.preventDefault(); }}
              onDrop={e => { e.preventDefault(); const moving = dragged.current; dragged.current = null; if (moving && moving !== id) place(moving, i); }}>
              <Picture frame={frame} photo={photos.get(id)!} />{id === cover && <span className="tag">{t.cabinet.cover}</span>}
            </button>
          ))}
        </div>
        {chosen && <div className="tools">
          <button className="round" aria-label={t.cabinet.earlier} disabled={at === 0} onClick={() => place(chosen, at - 1)}><Icon name="back" /></button>
          <button className="round" aria-label={t.cabinet.later} disabled={at === pages.length - 1} onClick={() => place(chosen, at + 1)}><Icon name="next" /></button>
          <button disabled={chosen === cover} onClick={() => onEdit({ cover: chosen })}>{t.cabinet.makeCover}</button>
          <button onClick={() => { onEdit({ remove: [chosen] }); setPicked(null); }}>{t.cabinet.takeOut}</button>
        </div>}
      </section>
      <section className="source" aria-label={t.cabinet.allPhotos}>
        <div className="line"><h2>{t.cabinet.allPhotos}</h2><span className="grow" />{onGoogle && <button onClick={onGoogle}><Icon name="cloud" />{t.cabinet.fromGoogle}</button>}</div>
        <Finder frame={frame} shelf={shelf} chosen={new Set(album.mediaIds)} onToggle={id => onEdit(album.mediaIds.includes(id) ? { remove: [id] } : { add: [id] })} onAddAll={ids => onEdit({ add: ids })} />
      </section>
      {asking && <Confirm title={t.cabinet.removeTitle} text={t.cabinet.removeText} action={t.remove.yes} onAction={onRemove} onClose={() => setAsking(false)} />}
    </div>
  );
}

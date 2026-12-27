import { useState, type ReactNode } from 'react';
import type { Album, Id } from '../domain/types';
import { useApp, useDispatch } from '../store/store';
import { t } from '../text/ru';

function Card({ title, children, onClose }: { title: string; children: ReactNode; onClose: () => void }) {
  return <div className="overlay" role="dialog" aria-modal="true" aria-label={title}><div className="card"><h2>{title}</h2>{children}<button onClick={onClose}>{t.common.cancel}</button></div></div>;
}

function NameForm({ start = '', action, onName }: { start?: string; action: string; onName: (name: string) => void }) {
  const [name, setName] = useState(start);
  return (
    <form className="ask-line" onSubmit={e => { e.preventDefault(); if (name.trim()) onName(name.trim()); }}>
      <input aria-label={t.ask.albumName} placeholder={t.ask.albumName} value={name} maxLength={60} onChange={e => setName(e.target.value)} />
      <button type="submit" className="primary" disabled={!name.trim()}>{action}</button>
    </form>
  );
}

export function AddToAlbum({ ids, onDone, onClose }: { ids: Id[]; onDone: () => void; onClose: () => void }) {
  const albums = useApp(s => s.frame.albums);
  const dispatch = useDispatch();
  const save = (album: Album) => { dispatch({ type: 'saveAlbum', album }); onDone(); };
  return (
    <Card title={t.library.toAlbum} onClose={onClose}>
      <NameForm action={t.library.create} onName={name => save({ id: `hand-${crypto.randomUUID()}`, name, mediaIds: ids, origin: 'hand' })} />
      {albums.length > 0 && <div className="row">{albums.map(a => <button key={a.id} onClick={() => save({ ...a, mediaIds: [...new Set([...a.mediaIds, ...ids])] })}>{a.name}</button>)}</div>}
    </Card>
  );
}

export function EditAlbum({ album, onClose }: { album: Album; onClose: () => void }) {
  const dispatch = useDispatch();
  return (
    <Card title={t.library.editAlbum} onClose={onClose}>
      <NameForm start={album.name} action={t.common.save} onName={name => { dispatch({ type: 'saveAlbum', album: { ...album, name } }); onClose(); }} />
      <button onClick={() => { dispatch({ type: 'saveAlbum', album: { ...album, mediaIds: [] } }); onClose(); }}>{t.library.dropAlbum}</button>
      <p className="quiet">{t.library.dropHint}</p>
    </Card>
  );
}

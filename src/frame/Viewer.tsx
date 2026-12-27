import { useEffect, useMemo, useState } from 'react';
import { Face } from '../demo/Face';
import { MediaImage } from '../demo/MediaImage';
import { dateAndPlace } from '../domain/selectors';
import type { Id, Media } from '../domain/types';
import { useApp, useDispatch } from '../store/store';
import { t } from '../text/ru';
import { ConfirmDelete } from './ConfirmDelete';
import { Icon } from './icons';
import { useGestures } from './useGestures';
import { VideoView } from './VideoView';

interface Props { media: Media[]; startId: Id; onClose: () => void; onPlaying: (p: boolean) => void }

export function Viewer({ media: given, startId, onClose, onPlaying }: Props) {
  const now = useApp(s => s.world.now);
  const stored = useApp(s => s.frame.media);
  // Список могли передать до удаления.
  const media = useMemo(() => { const ids = new Set(stored.map(m => m.id)); return given.filter(m => ids.has(m.id)); }, [given, stored]);
  const [deleting, setDeleting] = useState(false);
  const [id, setId] = useState(startId);
  const [playing, setPlaying] = useState(false);
  const [tagging, setTagging] = useState(false);
  const index = Math.max(0, media.findIndex(m => m.id === id));
  const current = media[index];
  const step = (by: number) => { const next = media[index + by]; if (next && !tagging && !deleting) { setId(next.id); setPlaying(false); } };
  const gestures = useGestures(current?.id ?? '', step, current?.kind === 'photo');
  useEffect(() => { onPlaying(playing); return () => onPlaying(false); }, [playing, onPlaying]);
  if (!current) return null;
  const leave = () => { const near = media[index + 1] ?? media[index - 1]; if (near) setId(near.id); else onClose(); };

  return (
    <div className="viewer" data-testid="viewer" data-id={current.id} {...gestures.handlers}>
      {current.kind === 'video' ? <VideoView key={current.id} media={current} playing={playing} onEnd={() => setPlaying(false)} /> : <div className="zoom" key={current.id} style={gestures.style}><MediaImage media={current} fit="contain" /></div>}
      <div className="viewer-bar top">
        <button onClick={onClose}><Icon name="close" />{t.viewer.close}</button>
        <span>{dateAndPlace(current, now)}</span>
        <span className="grow" />
        {current.kind === 'photo' && <button onClick={() => setTagging(true)}><Icon name="person" />{t.viewer.tag}</button>}
        <button onClick={() => { setPlaying(false); setDeleting(true); }}><Icon name="trash" />{t.remove.yes}</button>
      </div>
      <div className="viewer-bar bottom">
        <button className="round" aria-label={t.viewer.prev} disabled={index === 0} onClick={() => step(-1)}><Icon name="back" /></button>
        {current.kind === 'video' && <button className="primary" onClick={() => setPlaying(p => !p)}><Icon name={playing ? 'pause' : 'play'} />{playing ? t.viewer.pause : t.viewer.watch}</button>}
        <button className="round" aria-label={t.viewer.next} disabled={index === media.length - 1} onClick={() => step(1)}><Icon name="next" /></button>
      </div>
      {deleting && <ConfirmDelete media={[current]} onDelete={leave} onClose={() => setDeleting(false)} />}
      {tagging && <TagPerson media={current} onClose={() => setTagging(false)} />}
    </div>
  );
}

function TagPerson({ media, onClose }: { media: Media; onClose: () => void }) {
  const people = useApp(s => s.frame.people);
  const dispatch = useDispatch();
  const [name, setName] = useState('');
  const tag = (personId: Id) => { dispatch({ type: 'tagPerson', mediaId: media.id, personId }); onClose(); };
  const add = () => {
    const id = `person-${crypto.randomUUID()}`;
    dispatch({ type: 'namePerson', id, name });
    tag(id);
  };
  return (
    <div className="overlay" role="dialog" aria-modal="true" aria-label={t.viewer.whoTitle}>
      <div className="card">
        <h2>{t.viewer.whoTitle}</h2>
        <div className="row">{people.filter(p => p.name && !media.personIds.includes(p.id)).map(p => <button key={p.id} onClick={() => tag(p.id)}><Face person={p} small />{p.name}</button>)}</div>
        <form className="ask-line" onSubmit={e => { e.preventDefault(); if (name.trim()) add(); }}>
          <input aria-label={t.viewer.newName} placeholder={t.viewer.newName} value={name} maxLength={40} onChange={e => setName(e.target.value)} />
          <button type="submit" className="primary" disabled={!name.trim()}>{t.viewer.add}</button>
        </form>
        <button onClick={onClose}>{t.common.cancel}</button>
      </div>
    </div>
  );
}

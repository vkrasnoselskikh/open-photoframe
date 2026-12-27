import { useEffect, useRef, useState } from 'react';
import { MediaImage } from '../demo/MediaImage';
import { relativeDay } from '../domain/selectors';
import type { Media } from '../domain/types';
import { useApp, useKiosk } from '../store/store';
import { t } from '../text/ru';
import { ConfirmDelete } from './ConfirmDelete';
import { Icon } from './icons';
import { useIdle } from './useIdle';
import { useSwipe } from './useSwipe';

export type Screen = 'show' | 'library' | 'ask' | 'add' | 'settings';
const HIDE_CONTROLS_MS = 15_000;
/** Забытая пауза не должна останавливать рамку навсегда. */
const PAUSE_MS = 60_000;

export function Slideshow({ playlist, title, go, gear, onLoop }: { playlist: Media[]; title?: string; go: (s: Screen) => void; onLoop?: () => void; gear?: React.ReactNode }) {
  const kiosk = useKiosk();
  const now = useApp(s => s.world.now);
  const seconds = useApp(s => s.frame.settings.secondsPerPhoto);
  const drive = useApp(s => s.frame.drive);
  const [currentId, setCurrentId] = useState(playlist[0].id);
  const [controls, setControls] = useState(false);
  const [paused, setPaused] = useState(false);
  const [deleting, setDeleting] = useState<Media | null>(null);
  const found = playlist.findIndex(m => m.id === currentId);
  const index = Math.max(0, found);
  const current = playlist[index];

  const newest = useRef(playlist[0].id);
  const step = (by: number) => {
    // Пока показывали старое, пришло новое – оно идёт следующим.
    const fresh = by > 0 && playlist[0].id !== newest.current;
    newest.current = playlist[0].id;
    if (!fresh && onLoop && index + by >= playlist.length) return onLoop();
    setCurrentId(playlist[fresh ? 0 : (index + by + playlist.length) % playlist.length].id);
  };

  const advance = useRef(step);
  advance.current = step;
  // Таймер зависит только от кадра: перерисовки из-за часов или новых фото его не сбрасывают.
  useEffect(() => {
    if (paused || deleting) return;
    const timer = setInterval(() => advance.current(1), seconds * 1000);
    return () => clearInterval(timer);
  }, [current.id, paused, deleting, seconds]);
  useIdle(HIDE_CONTROLS_MS, controls, () => setControls(false));
  useIdle(PAUSE_MS, paused, () => setPaused(false));
  useIdle(PAUSE_MS, deleting !== null, () => setDeleting(null));
  const swipe = useSwipe(step);

  const leave = () => {
    const rest = playlist.filter(m => m.id !== current.id);
    if (!rest.length) return;
    // Без этого следующее фото приняли бы за только что пришедшее.
    newest.current = rest[0].id;
    setCurrentId(rest[index % rest.length].id);
  };

  // Число дня – крупно, как номер главы; «вчера» и «сегодня» остаются словами.
  const when = current.takenAt ? relativeDay(current.takenAt, now) : '';
  const [, date = '', rest = when] = /^(\d+) (.+)$/.exec(when) ?? [];

  const caption = (
    <div className="caption">
      {title && <span className="caption-title">{title}</span>}
      <div className="caption-line">{date && <span className="numeral">{date} </span>}<span>{[rest, current.place].filter(Boolean).join(' · ')}</span></div>
    </div>
  );

  return (<>
    <div className="show" data-testid="show" onClick={() => { if (!swipe.moved()) setControls(c => !c); }} {...swipe.handlers}>
      <div className="photo" key={current.id} data-testid="photo" data-id={current.id}>
        <MediaImage media={current} fit="contain" onError={() => step(1)} />
      </div>
      {!controls && caption}
      {controls && (
        <div className="controls" onClick={e => e.stopPropagation()}>
          <div className="controls-top">
            {drive.lastSyncAt && <span className="quiet">{t.show.updated(relativeDay(drive.lastSyncAt, now))}</span>}
            <button className="round" aria-label={t.remove.one} onClick={() => setDeleting(current)}><Icon name="trash" /></button>
            {gear}
          </div>
          {caption}
          <div className="controls-bottom">
            <button className="round" aria-label={t.show.prev} onClick={() => step(-1)}><Icon name="back" /></button>
            <button className="round" aria-label={paused ? t.show.play : t.show.pause} onClick={() => setPaused(p => !p)}><Icon name={paused ? 'play' : 'pause'} /></button>
            <button className="round" aria-label={t.show.next} onClick={() => step(1)}><Icon name="next" /></button>
            <span className="grow" />
            <button className="big" onClick={() => go('add')}><Icon name="plus" />{t.show.add}</button>
            <button className="big" onClick={() => go('library')}><Icon name="albums" />{t.show.albums}</button>
            <button className="big primary" onClick={() => go('ask')}><Icon name={kiosk ? 'search' : 'mic'} />{t.show.ask}</button>
          </div>
        </div>
      )}
    </div>
    {deleting && <ConfirmDelete media={[deleting]} onDelete={leave} onClose={() => setDeleting(null)} />}
  </>);
}

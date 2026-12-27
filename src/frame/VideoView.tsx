import { useEffect, useRef, useState } from 'react';
import { MediaImage } from '../demo/MediaImage';
import type { Media } from '../domain/types';
import { getBlob } from '../store/blobs';
import { t } from '../text/ru';
import { Icon } from './icons';

const DEMO_LENGTH_MS = 20_000;

/** Видео с одной большой кнопкой. Запускается только по нажатию человека. */
export function VideoView({ media, playing, onEnd }: { media: Media; playing: boolean; onEnd: () => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [url, setUrl] = useState<string | null>(null);
  const end = useRef(onEnd);
  end.current = onEnd;
  const key = media.src.type === 'blob' ? media.src.key : null;

  useEffect(() => {
    if (!key) return;
    let current: string | null = null;
    let gone = false;
    getBlob(key).then(b => { if (b && !gone) setUrl(current = URL.createObjectURL(b)); else if (!gone) end.current(); });
    return () => { gone = true; if (current) URL.revokeObjectURL(current); };
  }, [key]);
  useEffect(() => {
    if (!key) {
      if (!playing) return;
      const timer = setTimeout(() => end.current(), DEMO_LENGTH_MS);
      return () => clearTimeout(timer);
    }
    if (playing) video.current?.play().catch(() => end.current()); else video.current?.pause();
  }, [key, url, playing]);

  return (
    <div className={`video${playing ? ' playing' : ''}`} data-testid="video">
      {key ? url && <video ref={video} src={url} className="art whole" playsInline onEnded={onEnd} onError={onEnd} /> : <MediaImage media={media} />}
    </div>
  );
}

/** Поздравление на весь экран: человек уже нажал «Смотреть», поэтому играет сразу. */
export function VideoScreen({ media, onPlaying, onClose }: { media: Media; onPlaying: (p: boolean) => void; onClose: () => void }) {
  const [playing, setPlaying] = useState(true);
  useEffect(() => { onPlaying(playing); }, [playing, onPlaying]);
  return (
    <div className="viewer">
      <VideoView media={media} playing={playing} onEnd={onClose} />
      <div className="viewer-bar bottom">
        <button className="round" aria-label={playing ? t.viewer.pause : t.viewer.watch} onClick={() => setPlaying(p => !p)}><Icon name={playing ? 'pause' : 'play'} /></button>
        <button onClick={onClose}><Icon name="close" />{t.viewer.close}</button>
      </div>
    </div>
  );
}

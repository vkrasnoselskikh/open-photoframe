import { useEffect, useRef, useState } from 'react';
import type { Media } from '../domain/types';
import { getBlob } from '../store/blobs';
import { DemoArt, parseArt } from './art';

/** Фото из демо-набора или из памяти рамки. */
export function MediaImage({ media, onError, fit = 'cover' }: { media: Media; onError?: () => void; fit?: 'cover' | 'contain' }) {
  const [url, setUrl] = useState<string | null>(null);
  const fail = useRef(onError);
  fail.current = onError;
  const { src } = media;
  const key = src.type === 'blob' ? src.key : null;
  const badArt = src.type === 'demo' && !parseArt(src.art);

  useEffect(() => { if (badArt) fail.current?.(); }, [badArt, media.id]);
  useEffect(() => {
    if (!key) return;
    let current: string | null = null;
    let gone = false;
    getBlob(key).then(blob => {
      if (gone) return;
      if (!blob) return fail.current?.();
      current = URL.createObjectURL(blob);
      setUrl(current);
    }, () => { if (!gone) fail.current?.(); });
    return () => { gone = true; setUrl(null); if (current) URL.revokeObjectURL(current); };
  }, [key]);

  if (src.type === 'demo') return badArt ? null : <DemoArt art={src.art} />;
  if (!url) return null;
  // Снимок целиком, а поля закрывает его же размытая копия: вертикальные фото не обрезаются.
  return fit === 'contain'
    ? <><img draggable={false} className="art blur" src={url} alt="" /><img draggable={false} className="art whole" src={url} alt="" onError={() => fail.current?.()} /></>
    : <img draggable={false} className="art" src={url} alt="" onError={() => fail.current?.()} />;
}

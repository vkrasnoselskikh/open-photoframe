import type { Media } from '../domain/types';
import { getBlob } from '../store/blobs';

const EDGE = 400;
const QUALITY = 0.72;
const VIDEO_MS = 8_000;

async function shrink(source: CanvasImageSource, width: number, height: number): Promise<Blob | null> {
  const k = Math.min(1, EDGE / Math.max(width, height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width * k)); canvas.height = Math.max(1, Math.round(height * k));
  canvas.getContext('2d')!.drawImage(source, 0, 0, canvas.width, canvas.height);
  return new Promise(done => canvas.toBlob(done, 'image/jpeg', QUALITY));
}

async function frameOf(blob: Blob): Promise<Blob | null> {
  const url = URL.createObjectURL(blob);
  const video = document.createElement('video');
  try {
    await new Promise<void>((done, fail) => {
      const timer = setTimeout(() => fail(new Error('Видео не открылось')), VIDEO_MS);
      video.muted = true; video.preload = 'auto';
      // Самый первый кадр часто чёрный.
      video.onloadeddata = () => { video.currentTime = Math.min(1, (video.duration || 0) / 2); };
      video.onseeked = () => { clearTimeout(timer); done(); };
      video.onerror = () => { clearTimeout(timer); fail(new Error('Видео не открылось')); };
      video.src = url;
    });
    return await shrink(video, video.videoWidth, video.videoHeight);
  } finally { video.removeAttribute('src'); URL.revokeObjectURL(url); }
}

/** Маленькая копия для кабинета. */
export async function makePreview(m: Media): Promise<Blob | null> {
  const blob = m.src.type === 'blob' ? await getBlob(m.src.key) : undefined;
  if (!blob) return null;
  if (m.kind === 'video') return frameOf(blob);
  const bitmap = await createImageBitmap(blob);
  try { return await shrink(bitmap, bitmap.width, bitmap.height); } finally { bitmap.close(); }
}

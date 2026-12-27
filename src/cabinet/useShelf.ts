import { useCallback, useEffect, useRef, useState } from 'react';
import { applyOp, type AlbumOp } from '../../server/ops';
import { api, type Shelf } from './api';

const POLL_MS = 3_000;

export interface Shelving {
  shelf: Shelf | null;
  failed: boolean;
  edit(album: string, op: AlbumOp): void;
  remove(album: string): void;
  /** null убирает с холста. */
  move(item: string, place: [number, number] | null): void;
}

/** Альбомы рамки. Правка видна сразу; если не дошла до сервера, возвращается как было. */
export function useShelf(frame: string): Shelving {
  const [shelf, setShelf] = useState<Shelf | null>(null);
  const [failed, setFailed] = useState(false);
  const server = useRef<Shelf | null>(null);
  const waiting = useRef(0);
  const queue = useRef<Promise<void>>(Promise.resolve());

  const load = useCallback(async () => {
    if (waiting.current) return;
    try {
      const next = await api<Shelf | { rev: number }>(`/frames/${frame}/library?rev=${server.current?.rev ?? -1}`);
      if (waiting.current || !('media' in next)) return;
      server.current = next; setShelf(next);
    } catch { /* повторим через несколько секунд */ }
  }, [frame]);
  useEffect(() => {
    void load();
    const timer = setInterval(() => void load(), POLL_MS);
    return () => clearInterval(timer);
  }, [load]);

  const change = (local: (s: Shelf) => Shelf, send: () => Promise<unknown>) => {
    setShelf(s => s && local(s));
    waiting.current++;
    queue.current = queue.current.then(send).then(() => setFailed(false), () => { setFailed(true); setShelf(server.current); })
      .then(() => { waiting.current--; return load(); });
  };
  return {
    shelf, failed,
    edit: (id, op) => change(s => {
      const known = s.albums.find(a => a.id === id);
      const next = { ...applyOp(known ?? { name: '', mediaIds: [], origin: 'hand' }, op), id };
      return { ...s, albums: known ? s.albums.map(a => (a === known ? next : a)) : [...s.albums, next] };
    }, () => api(`/frames/${frame}/albums/${encodeURIComponent(id)}`, 'POST', op)),
    remove: id => change(s => ({ ...s, albums: s.albums.filter(a => a.id !== id) }), () => api(`/frames/${frame}/albums/${encodeURIComponent(id)}`, 'DELETE')),
    move: (item, place) => change(s => {
      const { [item]: _, ...board } = s.board;
      return { ...s, board: place ? { ...board, [item]: place } : board };
    }, () => api(`/frames/${frame}/board`, 'POST', place ? { item, x: place[0], y: place[1] } : { item, x: null })),
  };
}

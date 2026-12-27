import type { ShelfAlbum } from '../../server/ops';

export interface Me { name: string; photos: boolean }
export interface Pick { id: string; state: 'open' | 'ready' | 'done' | 'expired'; total: number; left: number }
export interface Frame { id: string; name: string; seenAt: string; pick: Pick | null }
export interface Photo { id: string; kind: 'photo' | 'video'; takenAt: string | null; place: string | null; country: string | null; folder: string | null; topics: string[]; preview: boolean }
export type Album = ShelfAlbum & { id: string };
/** shared: null – рамка ещё ничего не прислала, false – показ выключили на рамке. */
export interface Shelf { rev: number; shared: boolean | null; media: Photo[]; albums: Album[]; board: Record<string, [number, number]> }

export class Problem extends Error { status: number; constructor(status: number) { super(String(status)); this.status = status; } }
export async function api<T>(path: string, method = 'GET', body?: unknown): Promise<T> {
  const r = await fetch(`/api${path}`, { method, body: body === undefined ? undefined : JSON.stringify(body) });
  if (!r.ok) throw new Problem(r.status);
  return await r.json() as T;
}
export const previewUrl = (frame: string, photo: string) => `/api/frames/${frame}/media/${encodeURIComponent(photo)}`;

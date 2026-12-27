/** Альбом, каким его видят сервер и кабинет. */
export interface ShelfAlbum { name: string; mediaIds: string[]; origin: string; asked?: string; cover?: string; ordered?: true }

/** Правки из кабинета: действия, а не готовый список, чтобы не затереть то, что рамка скачала тем временем. */
export interface AlbumOp { name?: string; add?: string[]; remove?: string[]; cover?: string; order?: string[] }

export function applyOp(album: ShelfAlbum, op: AlbumOp): ShelfAlbum {
  const next = { ...album };
  if (op.name?.trim()) next.name = op.name.trim().slice(0, 60);
  if (op.remove) { const gone = new Set(op.remove); next.mediaIds = next.mediaIds.filter(id => !gone.has(id)); }
  if (op.add) next.mediaIds = [...new Set([...next.mediaIds, ...op.add])];
  if (op.order) {
    const has = new Set(next.mediaIds);
    next.mediaIds = [...new Set([...op.order.filter(id => has.has(id)), ...next.mediaIds])];
    next.ordered = true;
  }
  if (op.cover) next.cover = op.cover;
  if (next.cover && !next.mediaIds.includes(next.cover)) delete next.cover;
  return next;
}

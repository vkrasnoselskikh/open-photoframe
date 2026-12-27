import type { Album, Photo } from './api';

/** Снимки альбома в том порядке, в каком их покажет рамка: без ручного порядка – от новых к старым. */
export function pagesOf(album: Album, photos: Map<string, Photo>): Photo[] {
  const inside = album.mediaIds.flatMap(id => photos.get(id) ?? []);
  return album.ordered ? inside : inside.sort((a, b) => (b.takenAt ?? '').localeCompare(a.takenAt ?? ''));
}
export const coverOf = (album: Album, pages: Photo[]): Photo | undefined => pages.find(p => p.id === album.cover) ?? pages.find(p => p.kind === 'photo') ?? pages[0];

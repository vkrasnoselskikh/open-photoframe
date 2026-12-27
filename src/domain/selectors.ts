import { day, addDays } from './dates';
import type { QueryContext } from './query-ru';
import type { FrameState, Greeting, Media } from './types';

export const newestFirst = (media: Media[]) => [...media].sort((a, b) => (b.takenAt ?? '').localeCompare(a.takenAt ?? ''));

const isDue = (g: Greeting, now: string) => g.showOn === null || g.showOn <= day(now);

/** Выбор папок в кабинете касается только фото из облака. */
export const inChosenFolders = ({ settings: { folders } }: FrameState, m: Media) =>
  m.source !== 'google' || folders.length === 0 || (m.folder !== undefined && folders.includes(m.folder));

/** Всё, кроме невыбранных папок и видео из поздравлений, чей день ещё не наступил. */
export function visibleMedia(f: FrameState, now: string): Media[] {
  const hidden = new Set(f.greetings.filter(g => !isDue(g, now)).map(g => g.mediaId));
  return f.media.filter(m => !hidden.has(m.id) && inChosenFolders(f, m));
}

export const visibleVideos = (f: FrameState, now: string) => newestFirst(visibleMedia(f, now).filter(m => m.kind === 'video'));

export const visibleGreeting = (f: FrameState, now: string): Greeting | null =>
  f.greetings.find(g => g.status === 'new' && isDue(g, now)) ?? null;

export function showPlaylist(f: FrameState): Media[] {
  const photos = newestFirst(f.media.filter(m => m.kind === 'photo' && inChosenFolders(f, m)));
  const chosen = photos.filter(m => f.settings.personId && m.personIds.includes(f.settings.personId));
  return chosen.length ? chosen : photos;
}

export function storage(f: FrameState) {
  const used = f.media.reduce((sum, m) => sum + m.bytes, 0);
  const free = Math.max(0, f.capacityBytes - used);
  return { used, free, low: free < f.capacityBytes * 0.1 };
}

export function queryContext(f: FrameState, now: string): QueryContext {
  const media = visibleMedia(f, now);
  const unique = (xs: string[]) => [...new Set(xs)];
  return { people: f.people, places: unique([...media.flatMap(m => m.place ?? []), ...media.flatMap(m => m.country ?? [])]), topics: unique(media.flatMap(m => m.topics)), albums: f.albums, now };
}

const MONTHS_OF = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];

export function relativeDay(iso: string, now: string): string {
  const d = day(iso);
  const today = day(now);
  if (d === today) return 'сегодня';
  if (d === addDays(today, -1)) return 'вчера';
  const text = `${Number(d.slice(8))} ${MONTHS_OF[Number(d.slice(5, 7)) - 1]}`;
  return d.slice(0, 4) === today.slice(0, 4) ? text : `${text} ${d.slice(0, 4)}`;
}

const HOME_COUNTRY = 'Россия';

/** «3 июля 2024 · Кемер, Турция». */
export const dateAndPlace = (m: Media, now: string, { showDate, showPlace } = { showDate: true, showPlace: true }): string => [
  showDate && m.takenAt && relativeDay(m.takenAt, now),
  showPlace && [m.place, m.country !== HOME_COUNTRY && m.country].filter(Boolean).join(', '),
].filter(Boolean).join(' · ');

export function isNight(night: { on: boolean; from: string; to: string }, now: string): boolean {
  if (!night.on || night.from === night.to) return false;
  const d = new Date(now);
  const time = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  return night.from < night.to ? time >= night.from && time < night.to : time >= night.from || time < night.to;
}

/** Лента по дням; media уже от новых к старым, фото без даты – последней группой. */
export function byDay(media: Media[], now: string): { id: string; date: string; places: string; items: Media[] }[] {
  const days = new Map<string, Media[]>();
  for (const m of media) {
    const id = m.takenAt ? day(m.takenAt) : '';
    const items = days.get(id);
    if (items) items.push(m); else days.set(id, [m]);
  }
  return [...days].map(([id, items]) => {
    const date = id ? relativeDay(id, now) : 'без даты';
    return { id, items, date: date[0].toUpperCase() + date.slice(1), places: [...new Set(items.flatMap(m => m.place ?? []))].slice(0, 2).join(', ') };
  });
}

import { inChosenFolders } from './selectors';
import type { Action, Album, AppState, FrameSettings, FrameState, Media, PendingChange, PendingGreeting, Person } from './types';

export const CODE_LIFETIME_MS = 10 * 60_000;
const CAPACITY = 128e9;

export function initialState(now: string = new Date().toISOString(), cloud: Media[] = []): AppState {
  return {
    frame: {
      onboarded: false, media: [], people: [], albums: [], greetings: [],
      settings: { name: 'Фоторамка', personId: null, folders: [], secondsPerPhoto: 10, showDate: true, showPlace: true, night: { on: false, from: '23:00', to: '07:00' }, pin: null },
      settingsChangedAt: {}, google: { connected: false, lastSyncAt: null }, bindCode: null, boundTo: null, capacityBytes: CAPACITY,
    },
    portal: { account: null, pending: [], pendingGreetings: [] },
    world: { now, clockOffset: 0, online: true, llm: 'gpt-6-luna', screen: 11, portrait: false, cloud },
  };
}

export function checkBindCode(s: AppState, code: string): 'ok' | 'wrong' | 'expired' {
  const current = s.frame.bindCode;
  if (!current || current.code !== code) return 'wrong';
  return Date.parse(s.world.now) < Date.parse(current.expiresAt) ? 'ok' : 'expired';
}

/** Рамка привязана именно к тому аккаунту, который сейчас открыт в кабинете. */
export const isBound = (s: AppState) => s.portal.account !== null && s.frame.boundTo === s.portal.account.id;

/** Записывает новый список альбомов: пустые исчезают, время правок и удалений запоминается для кабинета. */
function withAlbums(frame: FrameState, albums: Album[], now: string): FrameState {
  const before = new Map(frame.albums.map(a => [a.id, a]));
  const kept = albums.filter(a => a.mediaIds.length > 0).map(a => (before.get(a.id) === a ? a : { ...a, changedAt: now }));
  const left = new Set(kept.map(a => a.id));
  const goneAlbums = Object.fromEntries(Object.entries(frame.goneAlbums ?? {}).filter(([id]) => !left.has(id)));
  for (const id of before.keys()) if (!left.has(id)) goneAlbums[id] = now;
  return { ...frame, albums: kept, goneAlbums };
}

function addMedia(frame: FrameState, incoming: Media[], now: string): FrameState {
  // То же фото принесли сами: выбор папок облака его больше не прячет.
  const brought = new Map(incoming.filter(m => m.source !== 'google').map(m => [m.hash, m.source]));
  if (frame.media.some(m => m.source === 'google' && brought.has(m.hash))) {
    frame = { ...frame, media: frame.media.map(m => (m.source === 'google' && brought.has(m.hash) ? { ...m, source: brought.get(m.hash)! } : m)) };
  }
  const known = new Set(frame.media.map(m => m.hash));
  const fresh = incoming.filter(m => !known.has(m.hash) && known.add(m.hash));
  if (fresh.length === 0) return frame;

  const people: Person[] = [...frame.people];
  const albums: Album[] = [...frame.albums];
  for (const m of fresh) {
    for (const id of m.personIds) if (!people.some(p => p.id === id)) people.push({ id, name: null });
    if (!m.folder) continue;
    const at = albums.findIndex(a => a.id === `folder:${m.folder}`);
    if (at >= 0) albums[at] = { ...albums[at], mediaIds: [...albums[at].mediaIds, m.id] };
    else albums.push({ id: `folder:${m.folder}`, name: m.folder, mediaIds: [m.id], origin: 'folder' });
  }
  return withAlbums({ ...frame, onboarded: true, media: [...frame.media, ...fresh], people }, albums, now);
}

function deleteMedia(frame: FrameState, ids: Set<string>, now: string): FrameState {
  const cloud = frame.media.filter(m => ids.has(m.id) && m.source === 'google').map(m => m.hash);
  const albums = frame.albums.map(a => (a.mediaIds.some(id => ids.has(id)) ? { ...a, mediaIds: a.mediaIds.filter(id => !ids.has(id)) } : a));
  return {
    ...withAlbums(frame, albums, now),
    media: frame.media.filter(m => !ids.has(m.id)),
    greetings: frame.greetings.filter(g => !ids.has(g.mediaId)),
    ...(cloud.length > 0 && { removed: [...(frame.removed ?? []), ...cloud] }),
  };
}

/** Поле меняется, только если на рамке его не трогали позже. */
function applySettings(frame: FrameState, { patch, at }: PendingChange): FrameState {
  const keys = (Object.keys(patch) as (keyof FrameSettings)[]).filter(k => (frame.settingsChangedAt[k] ?? '') <= at);
  if (keys.length === 0) return frame;
  return {
    ...frame,
    settings: { ...frame.settings, ...Object.fromEntries(keys.map(k => [k, patch[k]])) },
    settingsChangedAt: { ...frame.settingsChangedAt, ...Object.fromEntries(keys.map(k => [k, at])) },
  };
}

function receiveGreeting(frame: FrameState, { greeting, media }: PendingGreeting, now: string): FrameState {
  const next = addMedia(frame, [media], now);
  // То же видео могли прислать раньше: тогда поздравление ссылается на уже сохранённое.
  const stored = next.media.find(m => m.hash === media.hash)!;
  return { ...next, greetings: [...next.greetings, { ...greeting, mediaId: stored.id }] };
}

function sync(s: AppState): AppState {
  if (!s.world.online) return s;
  let frame = s.portal.pending.reduce(applySettings, s.frame);
  frame = s.portal.pendingGreetings.reduce((f, g) => receiveGreeting(f, g, s.world.now), frame);
  if (frame.google.connected) {
    frame = addMedia(frame, s.world.cloud.filter(m => inChosenFolders(frame, m) && !frame.removed?.includes(m.hash)), s.world.now);
    frame = { ...frame, google: { connected: true, lastSyncAt: s.world.now } };
  }
  return { ...s, frame, portal: { ...s.portal, pending: [], pendingGreetings: [] } };
}

export function reducer(s: AppState, a: Action): AppState {
  const frame = (patch: Partial<FrameState>): AppState => ({ ...s, frame: { ...s.frame, ...patch } });
  switch (a.type) {
    case 'tick': return s;
    case 'reset': return initialState(s.world.now, a.cloud);
    case 'setWorld': return sync({ ...s, world: { ...s.world, ...a.patch } });
    case 'setCapacity': return frame({ capacityBytes: a.bytes });
    case 'finishOnboarding': return frame({ onboarded: true });
    case 'addMedia': return { ...s, frame: addMedia(s.frame, a.media, s.world.now) };
    case 'deleteMedia': return { ...s, frame: deleteMedia(s.frame, new Set(a.ids), s.world.now) };
    case 'locate': return frame({ media: s.frame.media.map(m => (Object.hasOwn(a.found, m.id) ? { ...m, ...a.found[m.id] } : m)) });
    case 'addCloudMedia': return sync({ ...s, world: { ...s.world, cloud: [...s.world.cloud, ...a.media] } });
    case 'namePerson': {
      const person = { id: a.id, name: a.name.trim() ? a.name.trimStart() : null };
      const known = s.frame.people.some(p => p.id === a.id);
      return frame({ people: known ? s.frame.people.map(p => (p.id === a.id ? person : p)) : [...s.frame.people, person] });
    }
    case 'tagPerson': return frame({
      media: s.frame.media.map(m => (m.id === a.mediaId && !m.personIds.includes(a.personId) ? { ...m, personIds: [...m.personIds, a.personId] } : m)),
    });
    // Альбом остаётся на своём месте; пустой исчезает, фото при этом остаются.
    case 'saveAlbum': {
      const known = s.frame.albums.some(x => x.id === a.album.id);
      const albums = known ? s.frame.albums.map(x => (x.id === a.album.id ? a.album : x)) : [...s.frame.albums, a.album];
      return { ...s, frame: withAlbums(s.frame, albums, s.world.now) };
    }
    case 'mergeAlbums': {
      const has = new Set(s.frame.media.map(m => m.id));
      const came = new Map(a.albums.map(x => [x.id, { ...x, mediaIds: x.mediaIds.filter(id => has.has(id)) }]));
      const known = new Set(s.frame.albums.map(x => x.id));
      const albums = [...s.frame.albums.map(x => came.get(x.id) ?? x), ...[...came.values()].filter(x => !known.has(x.id))];
      const settled = new Set([...a.gone, ...came.keys()]);
      return frame({
        albums: albums.filter(x => x.mediaIds.length > 0 && !a.gone.includes(x.id)),
        goneAlbums: Object.fromEntries(Object.entries(s.frame.goneAlbums ?? {}).filter(([id]) => !settled.has(id))),
      });
    }
    case 'changeSettings': {
      // Порядок правок – по настоящим часам: дату в панели отладки можно вернуть назад.
      const change = { patch: a.patch, at: new Date(Date.parse(s.world.now) - s.world.clockOffset).toISOString() };
      if (a.from === 'frame') return { ...s, frame: applySettings(s.frame, change) };
      return sync({ ...s, portal: { ...s.portal, pending: [...s.portal.pending, change] } });
    }
    case 'newBindCode': return frame({
      bindCode: { code: a.code, expiresAt: new Date(Date.parse(s.world.now) + CODE_LIFETIME_MS).toISOString() },
    });
    case 'bind':
      if (!s.portal.account || !s.world.online || checkBindCode(s, a.code) !== 'ok') return s;
      return frame({ boundTo: s.portal.account.id, bindCode: null });
    case 'unbind': return {
      ...s,
      frame: { ...s.frame, boundTo: null, google: { ...s.frame.google, connected: false } },
      portal: { ...s.portal, pending: [], pendingGreetings: [] },
    };
    case 'signIn': return { ...s, portal: { ...s.portal, account: { id: `demo-${a.via}`, name: 'Аня', via: a.via } } };
    case 'signOut': return { ...s, portal: { ...s.portal, account: null } };
    case 'connectGoogle': return sync(frame({ google: { ...s.frame.google, connected: true } }));
    case 'sync': return sync(s);
    case 'sendGreeting': return sync({
      ...s, portal: { ...s.portal, pendingGreetings: [...s.portal.pendingGreetings, { greeting: a.greeting, media: a.media }] },
    });
    case 'setGreeting': return frame({ greetings: s.frame.greetings.map(g => (g.id === a.id ? { ...g, status: a.status } : g)) });
  }
}

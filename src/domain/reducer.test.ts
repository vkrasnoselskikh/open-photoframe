import { describe, expect, it } from 'vitest';
import { checkBindCode, initialState, reducer } from './reducer';
import { showPlaylist, visibleMedia } from './selectors';
import type { Action, AppState, Media } from './types';

const T = (hhmm: string) => `2026-05-10T${hhmm}:00.000Z`;
const photo = (id: string, extra: Partial<Media> = {}): Media => ({
  id, kind: 'photo', src: { type: 'demo', art: id }, takenAt: T('08:00'), addedAt: T('09:00'),
  topics: [], personIds: [], source: 'google', hash: `h-${id}`, bytes: 1, ...extra,
});
const start = (): AppState => {
  const s = initialState(T('10:00'));
  return { ...s, world: { ...s.world, cloud: [] } };
};
const run = (s: AppState, ...actions: Action[]) => actions.reduce((acc, a) => reducer(acc, a), s);
const at = (s: AppState, hhmm: string): AppState => ({ ...s, world: { ...s.world, now: T(hhmm) } });
const bound = () => run(start(), { type: 'signIn', via: 'google' }, { type: 'newBindCode', code: '482913' }, { type: 'bind', code: '482913' });

describe('медиатека', () => {
  it('одинаковые файлы дают одну запись', () => {
    const s = run(start(), { type: 'addMedia', media: [photo('a'), photo('b', { hash: 'h-a' })] }, { type: 'addMedia', media: [photo('c', { hash: 'h-a' })] });
    expect(s.frame.media.map(m => m.id)).toEqual(['a']);
  });
  it('новые лица появляются без имени', () => {
    const s = run(start(), { type: 'addMedia', media: [photo('a', { personIds: ['misha'] })] });
    expect(s.frame.people).toEqual([{ id: 'misha', name: null }]);
  });
  it('из папок получаются альбомы, повторная загрузка их дополняет', () => {
    const s = run(start(), { type: 'addMedia', media: [photo('a', { folder: 'Дача' })] }, { type: 'addMedia', media: [photo('b', { folder: 'Дача' })] });
    expect(s.frame.albums).toMatchObject([{ name: 'Дача', mediaIds: ['a', 'b'], origin: 'folder' }]);
  });
  it('добавленные фото заканчивают первое включение', () => {
    expect(run(start(), { type: 'addMedia', media: [photo('a')] }).frame.onboarded).toBe(true);
  });
});

it('имя из двух слов можно набирать по буквам, пустое имя – снова «Кто это?»', () => {
  const type = (name: string) => run(start(), { type: 'namePerson', id: 'v', name }).frame.people[0].name;
  expect(type('Дедушка ')).toBe('Дедушка ');
  expect(type('  ')).toBeNull();
});

describe('настройки из двух мест', () => {
  it('в сети изменение из кабинета применяется сразу', () => {
    const s = run(bound(), { type: 'changeSettings', from: 'portal', patch: { secondsPerPhoto: 30 } });
    expect(s.frame.settings.secondsPerPhoto).toBe(30);
    expect(s.portal.pending).toEqual([]);
  });
  it('без сети изменение ждёт и применяется, когда сеть появилась', () => {
    let s = run(bound(), { type: 'setWorld', patch: { online: false } }, { type: 'changeSettings', from: 'portal', patch: { secondsPerPhoto: 30 } });
    expect(s.frame.settings.secondsPerPhoto).not.toBe(30);
    expect(s.portal.pending).toHaveLength(1);
    s = run(s, { type: 'setWorld', patch: { online: true } });
    expect(s.frame.settings.secondsPerPhoto).toBe(30);
    expect(s.portal.pending).toEqual([]);
  });
  it('побеждает более позднее изменение того же поля', () => {
    let s = run(bound(), { type: 'setWorld', patch: { online: false } }, { type: 'changeSettings', from: 'portal', patch: { personId: 'misha' } });
    s = run(at(s, '10:05'), { type: 'changeSettings', from: 'frame', patch: { personId: 'anya' } }, { type: 'setWorld', patch: { online: true } });
    expect(s.frame.settings.personId).toBe('anya');
  });
  it('изменения разных полей не мешают друг другу', () => {
    let s = run(bound(), { type: 'setWorld', patch: { online: false } }, { type: 'changeSettings', from: 'portal', patch: { personId: 'misha' } });
    s = run(at(s, '10:05'), { type: 'changeSettings', from: 'frame', patch: { secondsPerPhoto: 5 } }, { type: 'setWorld', patch: { online: true } });
    expect(s.frame.settings).toMatchObject({ personId: 'misha', secondsPerPhoto: 5 });
  });
});

describe('привязка', () => {
  const ready = () => run(start(), { type: 'signIn', via: 'google' }, { type: 'newBindCode', code: '482913' });
  it('верный код привязывает рамку к аккаунту', () => {
    const s = run(ready(), { type: 'bind', code: '482913' });
    expect(s.frame.boundTo).toBe(s.portal.account!.id);
    expect(s.frame.bindCode).toBeNull();
  });
  it('неверный код ничего не меняет', () => {
    const s = ready();
    expect(checkBindCode(s, '111111')).toBe('wrong');
    expect(run(s, { type: 'bind', code: '111111' })).toBe(s);
  });
  it('код живёт 10 минут', () => {
    expect(checkBindCode(at(ready(), '10:09'), '482913')).toBe('ok');
    const late = at(ready(), '10:10');
    expect(checkBindCode(late, '482913')).toBe('expired');
    expect(run(late, { type: 'bind', code: '482913' })).toBe(late);
  });
  it('отвязка оставляет фото, но отключает облако дарителя', () => {
    const s = run(bound(), { type: 'addMedia', media: [photo('a')] }, { type: 'connectGoogle' }, { type: 'unbind' });
    expect(s.frame.media).toHaveLength(1);
    expect(s.frame.boundTo).toBeNull();
    expect(s.frame.google.connected).toBe(false);
  });
});

describe('облако', () => {
  it('подключённое Google Фото отдаёт фото, удаление в облаке их не удаляет', () => {
    let s = run(bound(), { type: 'addCloudMedia', media: [photo('a')] }, { type: 'connectGoogle' });
    expect(s.frame.media).toHaveLength(1);
    s = run({ ...s, world: { ...s.world, cloud: [] } }, { type: 'sync' });
    expect(s.frame.media).toHaveLength(1);
  });
  it('без сети новые фото ждут', () => {
    let s = run(bound(), { type: 'connectGoogle' }, { type: 'setWorld', patch: { online: false } }, { type: 'addCloudMedia', media: [photo('a')] });
    expect(s.frame.media).toHaveLength(0);
    s = run(s, { type: 'setWorld', patch: { online: true } });
    expect(s.frame.media).toHaveLength(1);
  });
  it('берёт только выбранные папки', () => {
    const s = run(bound(), { type: 'changeSettings', from: 'portal', patch: { folders: ['Дача'] } },
      { type: 'addCloudMedia', media: [photo('a', { folder: 'Дача' }), photo('b', { folder: 'Работа' })] }, { type: 'connectGoogle' });
    expect(s.frame.media.map(m => m.id)).toEqual(['a']);
  });
  it('поздравление, отправленное без сети, приходит позже', () => {
    const greeting = { id: 'g', mediaId: 'v', from: 'Аня', showOn: null, status: 'new' as const };
    let s = run(bound(), { type: 'setWorld', patch: { online: false } }, { type: 'sendGreeting', greeting, media: photo('v', { kind: 'video' }) });
    expect(s.frame.greetings).toEqual([]);
    s = run(s, { type: 'setWorld', patch: { online: true } });
    expect(s.frame.greetings).toEqual([greeting]);
    expect(s.frame.media.map(m => m.id)).toEqual(['v']);
    expect(s.portal.pendingGreetings).toEqual([]);
  });
});

describe('выбранные папки', () => {
  const google = () => run(bound(), { type: 'addCloudMedia', media: [photo('a', { folder: 'Дача' }), photo('b', { folder: 'Работа' })] }, { type: 'connectGoogle' });
  const only = (folders: string[]): Action => ({ type: 'changeSettings', from: 'portal', patch: { folders } });
  const shown = (s: AppState) => showPlaylist(s.frame).map(x => x.id).sort();
  it('действуют и на уже скопированное, выбор можно вернуть', () => {
    const s = run(google(), only(['Дача']));
    expect(shown(s)).toEqual(['a']);
    expect(visibleMedia(s.frame, s.world.now).map(x => x.id)).toEqual(['a']);
    expect(shown(run(s, only([])))).toEqual(['a', 'b']);
  });
  it('не прячут фото с флешки, даже если такое же есть в Google Фото', () => {
    const s = run(google(), only(['Дача']), { type: 'addMedia', media: [photo('u', { hash: 'h-b', source: 'usb', folder: 'Работа' })] });
    expect(shown(s)).toEqual(['a', 'b']);
  });
});

it('после возврата даты настройки снова меняются', () => {
  const day = 86_400_000;
  let s = start();
  s = { ...s, world: { ...s.world, clockOffset: 5 * day, now: new Date(Date.parse(T('10:00')) + 5 * day).toISOString() } };
  s = run(s, { type: 'changeSettings', from: 'frame', patch: { secondsPerPhoto: 30 } });
  s = { ...s, world: { ...s.world, clockOffset: 0, now: T('10:01') } };
  expect(run(s, { type: 'changeSettings', from: 'frame', patch: { secondsPerPhoto: 5 } }).frame.settings.secondsPerPhoto).toBe(5);
  expect(run(s, { type: 'changeSettings', from: 'portal', patch: { secondsPerPhoto: 60 } }).frame.settings.secondsPerPhoto).toBe(60);
});

describe('удаление фото', () => {
  it('убирает фото из альбомов и поздравлений; пустой альбом исчезает', () => {
    let s = run(start(), { type: 'addMedia', media: [photo('a', { folder: 'Дача', source: 'usb' }), photo('b', { folder: 'Дача', source: 'usb' }), photo('c', { folder: 'Море', source: 'usb' })] },
      { type: 'sendGreeting', media: photo('v', { kind: 'video', source: 'portal' }), greeting: { id: 'g', mediaId: 'v', from: 'Ани', showOn: null, status: 'new' } });
    s = run(s, { type: 'deleteMedia', ids: ['a', 'c', 'v'] });
    expect(s.frame.media.map(m => m.id)).toEqual(['b']);
    expect(s.frame.albums).toMatchObject([{ name: 'Дача', mediaIds: ['b'] }]);
    expect(s.frame.greetings).toEqual([]);
  });
  it('удалённое не возвращается из облака, но его можно принести снова самому', () => {
    let s = run(bound(), { type: 'addCloudMedia', media: [photo('a'), photo('b')] }, { type: 'connectGoogle' }, { type: 'deleteMedia', ids: ['a'] }, { type: 'sync' });
    expect(s.frame.media.map(m => m.id)).toEqual(['b']);
    s = run(s, { type: 'addMedia', media: [photo('a', { source: 'usb' })] });
    expect(s.frame.media.map(m => m.id)).toEqual(['b', 'a']);
  });
});

it('переименованный альбом папки пополняется из той же папки, а не раздваивается', () => {
  let s = reducer(initialState('2026-12-27T12:00:00'), { type: 'addMedia', media: [photo('a', { folder: 'DCIM' })] });
  s = reducer(s, { type: 'saveAlbum', album: { ...s.frame.albums[0], name: 'Лето' } });
  s = reducer(s, { type: 'addMedia', media: [photo('b', { folder: 'DCIM' })] });
  expect(s.frame.albums.map(a => [a.name, a.mediaIds])).toEqual([['Лето', ['a', 'b']]]);
});

describe('правки альбомов', () => {
  const NOW = '2026-05-10T12:00:00.000Z';
  const media = ['a', 'b'].map(id => ({ id, kind: 'photo' as const, src: { type: 'blob' as const, key: id }, takenAt: NOW, addedAt: NOW, topics: [], personIds: [], source: 'usb', hash: id, bytes: 1 }));
  const album = { id: 'x', name: 'Дача', mediaIds: ['a', 'b'], origin: 'hand' as const };
  const start = () => reducer(reducer(initialState(NOW), { type: 'addMedia', media }), { type: 'saveAlbum', album });
  it('помнит, когда альбом меняли и удалили', () => {
    expect(start().frame.albums[0].changedAt).toBe(NOW);
    expect(reducer(start(), { type: 'saveAlbum', album: { ...album, mediaIds: [] } }).frame.goneAlbums).toEqual({ x: NOW });
    const less = reducer({ ...start(), world: { ...start().world, now: '2026-05-11T12:00:00.000Z' } }, { type: 'deleteMedia', ids: ['a'] });
    expect(less.frame.albums[0]).toMatchObject({ mediaIds: ['b'], changedAt: '2026-05-11T12:00:00.000Z' });
    expect(reducer(less, { type: 'deleteMedia', ids: ['b'] }).frame.goneAlbums).toHaveProperty('x');
    expect(reducer(reducer(start(), { type: 'saveAlbum', album: { ...album, mediaIds: [] } }), { type: 'saveAlbum', album }).frame.goneAlbums).toEqual({});
  });
  it('пришедшее с сервера не считает своей правкой и не показывает пустое', () => {
    const s = reducer(start(), { type: 'mergeAlbums', gone: ['x'], albums: [{ ...album, id: 'y', mediaIds: ['b', 'нет'], changedAt: '2020-01-01T00:00:00.000Z' }, { ...album, id: 'z', mediaIds: ['нет'] }] });
    expect(s.frame.albums).toEqual([{ ...album, id: 'y', mediaIds: ['b'], changedAt: '2020-01-01T00:00:00.000Z' }]);
    expect(s.frame.goneAlbums ?? {}).toEqual({});
  });
});

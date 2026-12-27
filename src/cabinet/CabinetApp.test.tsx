import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { testServer } from '../../server/testing';
import { CabinetApp } from './CabinetApp';

let server: ReturnType<typeof testServer>;
const tab = { location: { href: '' }, close: vi.fn(), opener: {} as unknown };
beforeEach(() => {
  server = testServer();
  server.google.picks = ['a', 'b'].map(id => ({ id, type: 'PHOTO' as const, createTime: '2024-07-01T10:00:00Z', filename: `${id}.jpg`, bytes: new Uint8Array([1]) }));
  vi.stubGlobal('fetch', server.cabinet);
  vi.spyOn(window, 'open').mockReturnValue(tab as unknown as Window);
  history.replaceState(null, '', '/cabinet'); sessionStorage.clear();
});
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });
const button = (name: string | RegExp) => screen.findByRole('button', { name });
const frame = async () => await (await server.frame('/api/frame', { method: 'POST' })).json() as { token: string; code: string };
const as = (token: string) => ({ headers: { authorization: `Bearer ${token}` } });

it('без входа ведёт на вход через Google, ошибку входа объясняет', async () => {
  history.replaceState(null, '', '/cabinet?problem=login');
  render(<CabinetApp />);
  expect(await screen.findByRole('link', { name: 'Войти через Google' })).toHaveAttribute('href', '/auth/google');
  expect(screen.getByRole('alert')).toHaveTextContent('Войти не получилось');
});
it('код из QR переживает вход и подставляется сам', async () => {
  const { code } = await frame();
  history.replaceState(null, '', `/cabinet#${code}`);
  const { unmount } = render(<CabinetApp />);
  await screen.findByRole('link', { name: 'Войти через Google' });
  unmount();
  await server.login();
  history.replaceState(null, '', '/cabinet');
  render(<CabinetApp />);
  expect(await screen.findByLabelText('Код с экрана рамки')).toHaveValue(code);
  fireEvent.change(screen.getByLabelText('Чья это рамка?'), { target: { value: 'Рамка бабушки' } });
  fireEvent.click(await button('Привязать'));
  expect(await screen.findByRole('button', { name: /^Рамка бабушки/ })).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Подключить Google Фото' })).toHaveAttribute('href', '/auth/google?photos=1');
});
it('неверный код объясняет', async () => {
  await server.login();
  render(<CabinetApp />);
  fireEvent.change(await screen.findByLabelText('Код с экрана рамки'), { target: { value: '000 000' } });
  fireEvent.click(await button('Привязать'));
  expect(await screen.findByRole('alert')).toHaveTextContent('Такого кода нет');
});
it('выбор снимков: открывает Google Фото и показывает, сколько рамка скачала', async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  const { token, code } = await frame();
  await server.login(); await server.allowPhotos(); await server.post('/api/frames', { code, name: 'Рамка бабушки' });
  render(<CabinetApp />);
  fireEvent.click(await button('Добавить фото'));
  await waitFor(() => expect(tab.location.href).toMatch(/^https:\/\/photos\.google\.com\/picker\/.*\/autoclose$/));
  expect(tab.opener).toBeNull();
  expect(screen.getByText(/Отметьте снимки/)).toBeInTheDocument();
  server.google.finish();
  await act(() => vi.advanceTimersByTimeAsync(4_000));
  expect(await screen.findByText('Рамка скачивает: 0 из 2')).toBeInTheDocument();
  const { items } = await (await server.frame('/api/frame/items', as(token))).json() as { items: { id: string }[] };
  for (const i of items) await server.frame(`/api/frame/items/${i.id}`, { method: 'DELETE', ...as(token) });
  await act(() => vi.advanceTimersByTimeAsync(4_000));
  expect(await screen.findByText('Готово: 2 фото на рамке')).toBeInTheDocument();
  vi.useRealTimers();
});
it('отвязывает после подтверждения', async () => {
  const { code } = await frame();
  await server.login(); await server.post('/api/frames', { code, name: 'Рамка бабушки' });
  render(<CabinetApp />);
  fireEvent.click(await button(/^Рамка бабушки/));
  fireEvent.click(await button('Отвязать рамку'));
  fireEvent.click((await screen.findAllByRole('button', { name: 'Отвязать рамку' })).at(-1)!);
  expect(await screen.findByLabelText('Код с экрана рамки')).toBeInTheDocument();
});

describe('холст и редактор', () => {
  let id: string, token: string;
  const photos: [string, string, string | null][] = [['m-1', '2024-07-01T10:00:00', 'Кемер'], ['m-2', '2024-07-02T10:00:00', 'Кемер'], ['m-3', '2023-12-31T10:00:00', null]];
  const say = (path: string, method: string, body: unknown) => server.frame(path, { method, body: JSON.stringify(body), headers: { authorization: `Bearer ${token}` } });
  const shelf = async () => await (await server.cabinet(`/api/frames/${id}/library`)).json() as { albums: { name: string; mediaIds: string[]; cover?: string; ordered?: boolean }[] };
  const album = async () => (await shelf()).albums[0];
  beforeEach(async () => {
    const f = await frame(); token = f.token;
    await server.login(); id = (await server.post('/api/frames', { code: f.code, name: 'Рамка бабушки' })).id;
    for (const [m, takenAt, place] of photos) await say(`/api/frame/library/${m}`, 'PUT', { v: '1', kind: 'photo', takenAt, place, country: place && 'Турция', folder: null, topics: [], preview: btoa('x') });
    await say('/api/frame/albums', 'POST', { now: new Date().toISOString(), since: 0, albums: [{ id: 'a', name: 'Дача', mediaIds: ['m-3'], origin: 'hand', changedAt: new Date(Date.now() - 1000).toISOString() }] });
    render(<CabinetApp />);
  });
  const open = async () => fireEvent.click(await button(/^Дача/));
  const found = () => screen.getAllByTestId('found').map(x => x.getAttribute('data-id'));

  it('на холсте альбомы рамки; новый появляется сразу и открывается', async () => {
    expect(await button('Дача, 1 фото')).toBeInTheDocument();
    fireEvent.click(await button('Добавить на холст')); fireEvent.click(await button('Новый альбом'));
    fireEvent.change(await screen.findByLabelText('Название альбома'), { target: { value: 'Кемер' } });
    fireEvent.click(await button('Создать'));
    expect(await screen.findByRole('dialog', { name: 'Кемер' })).toBeInTheDocument();
    await waitFor(async () => expect((await shelf()).albums.map(a => a.name)).toEqual(['Дача', 'Кемер']));
  });
  it('поиск понимает те же фразы, что рамка; нажатие кладёт в альбом и убирает', async () => {
    await open();
    expect(found()).toEqual(['m-2', 'm-1', 'm-3']);
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'кемер 2024' } });
    expect(found()).toEqual(['m-2', 'm-1']);
    fireEvent.click(screen.getAllByTestId('found')[0]);
    expect(screen.getAllByTestId('page')).toHaveLength(2);
    await waitFor(async () => expect((await album()).mediaIds).toEqual(['m-3', 'm-2']));
    fireEvent.click(screen.getAllByTestId('found')[0]);
    await waitFor(async () => expect((await album()).mediaIds).toEqual(['m-3']));
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'абракадабра' } });
    expect(screen.getByText('Таких фото не нашлось')).toBeInTheDocument();
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'кемер' } });
    fireEvent.click(await button('Добавить все: 2'));
    await waitFor(async () => expect((await album()).mediaIds).toHaveLength(3));
  });
  it('снимок можно сделать обложкой, подвинуть и убрать', async () => {
    await server.post(`/api/frames/${id}/albums/a`, { add: ['m-1', 'm-2'] });
    await open();
    await waitFor(() => expect(screen.getAllByTestId('page')).toHaveLength(3), { timeout: 5_000 });
    fireEvent.click(screen.getAllByTestId('page')[1]);
    fireEvent.click(await button('Сделать обложкой')); fireEvent.click(await button('Раньше'));
    await waitFor(async () => expect(await album()).toMatchObject({ cover: 'm-1', mediaIds: ['m-1', 'm-2', 'm-3'], ordered: true }));
    fireEvent.click(await button('Убрать из альбома'));
    await waitFor(async () => expect((await album()).mediaIds).toEqual(['m-2', 'm-3']));
  }, 10_000);
  it('переименовывает и удаляет альбом', async () => {
    await open();
    const name = screen.getByLabelText('Название альбома');
    fireEvent.change(name, { target: { value: 'Дача 2023' } }); fireEvent.blur(name);
    await waitFor(async () => expect((await album()).name).toBe('Дача 2023'));
    fireEvent.click(await button('Удалить альбом')); fireEvent.click(await button('Удалить'));
    await waitFor(() => expect(screen.queryByRole('button', { name: /^Дача/ })).toBeNull());
    await waitFor(async () => expect((await shelf()).albums).toEqual([]));
  });
  it('если правка не дошла, говорит об этом и возвращает как было', async () => {
    await open();
    server.setOnline(false);
    fireEvent.click(screen.getAllByTestId('found')[0]);
    expect(await screen.findByRole('alert')).toHaveTextContent('Нет связи');
    server.setOnline(true);
    await waitFor(() => expect(screen.getAllByTestId('page')).toHaveLength(1));
  });
  it('показ выключен на рамке: объясняет, где включить', async () => {
    await server.frame('/api/frame/library', { method: 'DELETE', ...as(token) });
    expect(await screen.findByText(/Рамка не показывает фото/, undefined, { timeout: 5_000 })).toBeInTheDocument();
  }, 10_000);
});

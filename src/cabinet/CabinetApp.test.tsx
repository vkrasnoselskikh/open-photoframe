import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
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
  expect(await screen.findByRole('heading', { name: 'Рамка бабушки' })).toBeInTheDocument();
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
  fireEvent.click(await button('Отвязать рамку'));
  fireEvent.click((await screen.findAllByRole('button', { name: 'Отвязать рамку' })).at(-1)!);
  expect(await screen.findByLabelText('Код с экрана рамки')).toBeInTheDocument();
});

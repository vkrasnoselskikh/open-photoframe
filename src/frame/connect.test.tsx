import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { testServer } from '../../server/testing';
import { initialState } from '../domain/reducer';
import { createLink, LinkContext, type Link } from '../kiosk/link';
import { createStore, StoreContext, type Store } from '../store/store';
import { FrameApp } from './FrameApp';

let server: ReturnType<typeof testServer>, store: Store, link: Link, n = 0;
beforeEach(() => {
  server = testServer();
  store = createStore(`connect-${n++}`, { initial: initialState(), save: async () => {} });
  link = createLink({ server: location.origin, store, fetch: server.frame, decode: async () => true, put: async () => {} });
  render(<StoreContext value={store}><LinkContext value={link}><FrameApp /></LinkContext></StoreContext>);
});
afterEach(() => { link.close(); store.close(); });
const button = (name: string | RegExp) => screen.getByRole('button', { name });
const bind = async () => { await server.login(); await act(async () => { await link.askCode(); await server.post('/api/frames', { code: link.get().code!.code, name: 'Рамка бабушки' }); await link.sync(); }); };

it('«Из облака» показывает код и сам замечает привязку', async () => {
  expect(screen.queryByText('скоро')).toBeNull();
  fireEvent.click(button(/Из облака/));
  const code = await waitFor(() => screen.getByTestId('bind-code'));
  expect(code.textContent!.replace(/\D/g, '')).toBe(link.get().code!.code);
  await bind();
  expect(await screen.findByText('«Рамка бабушки», кабинет: Аня')).toBeInTheDocument();
  expect(screen.queryByTestId('bind-code')).toBeNull();
});
it('без связи честно говорит об этом', async () => {
  server.setOnline(false);
  fireEvent.click(button(/Из облака/));
  expect(await screen.findByText(/Нет связи с сервером/)).toBeInTheDocument();
});
it('в настройках видно, чей кабинет, и можно отвязать', async () => {
  await bind();
  fireEvent.click(button('Настройки')); fireEvent.click(button(/Подключения/));
  expect(screen.getByText('Подключено')).toBeInTheDocument();
  expect(screen.getByText('«Рамка бабушки», кабинет: Аня')).toBeInTheDocument();
  fireEvent.click(button('Отвязать рамку'));
  expect(link.get().bound).not.toBeNull();
  fireEvent.click(button('Отвязать'));
  await waitFor(() => expect(screen.getByText('Не подключено')).toBeInTheDocument());
});
it('показ в кабинете виден до привязки и выключается в настройках', async () => {
  fireEvent.click(button(/Из облака/));
  expect(await screen.findByText(/маленькие копии/)).toBeInTheDocument();
  fireEvent.click(button('Назад')); fireEvent.click(button('Настройки')); fireEvent.click(button(/Подключения/));
  const toggle = screen.getByRole('switch', { name: 'Показывать фото в кабинете' });
  expect(toggle).toBeChecked();
  fireEvent.click(toggle);
  expect(toggle).not.toBeChecked();
  expect(link.get().share).toBe(false);
});

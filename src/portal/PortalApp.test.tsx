import { act, fireEvent, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { demoPhotos } from '../demo/photos';
import type { Store } from '../store/store';
import { renderApp } from '../test/render';
import { PortalApp } from './PortalApp';

const click = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
const type = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const signedIn = (via: 'Google' | 'Facebook' = 'Google') => {
  const app = renderApp(<PortalApp />);
  click(`Войти через ${via}`);
  act(() => app.dispatch({ type: 'newBindCode', code: '482913' }));
  return app;
};
const bind = () => { type('Код рамки', '482 913'); click('Привязать'); };
const cloud = (app: Store) => act(() => app.dispatch({ type: 'addCloudMedia', media: demoPhotos('2026-12-27T12:00:00') }));
/** Рамка привязана и открыта её страница. */
const ready = () => {
  const app = renderApp(<PortalApp />);
  cloud(app);
  act(() => { app.dispatch({ type: 'signIn', via: 'google' }); app.dispatch({ type: 'newBindCode', code: '1' }); app.dispatch({ type: 'bind', code: '1' }); app.dispatch({ type: 'connectGoogle' }); app.dispatch({ type: 'namePerson', id: 'misha', name: 'Миша' }); });
  return app;
};

describe('вход', () => {
  it('только через Google и Facebook, без паролей, с пометкой «демо»', () => {
    const { container } = { container: document.body };
    renderApp(<PortalApp />);
    expect(screen.getAllByRole('button').map(b => b.textContent)).toEqual(['Войти через Google', 'Войти через Facebook']);
    expect(container.querySelector('input')).toBeNull();
    expect(container.textContent).toMatch(/демо/i);
  });
});

describe('привязка', () => {
  it('неверный код: понятная фраза, вход сохраняется, можно ввести другой', () => {
    const app = signedIn();
    type('Код рамки', '111111'); click('Привязать');
    expect(screen.getByRole('alert')).toHaveTextContent('Такого кода нет. Проверьте цифры на рамке');
    expect(app.get().portal.account).not.toBeNull();
    bind();
    expect(app.get().frame.boundTo).not.toBeNull();
  });
  it('истёкший код', () => {
    const app = signedIn();
    act(() => app.dispatch({ type: 'setWorld', patch: { clockOffset: 11 * 60_000 } }));
    bind();
    expect(screen.getByRole('alert')).toHaveTextContent('Код устарел. Возьмите новый на рамке');
  });
  it('рамка не в сети', () => {
    const app = signedIn();
    act(() => app.dispatch({ type: 'setWorld', patch: { online: false } }));
    bind();
    expect(screen.getByRole('alert')).toHaveTextContent(/не в сети/);
  });
});

it('путь дарителя: Facebook → код → отдельное согласие Google → имена → кого показывать', async () => {
  vi.useFakeTimers();
  const app = signedIn('Facebook');
  cloud(app);
  bind();
  type('Чья это рамка?', 'Рамка бабушки'); click('Дальше');
  expect(screen.getByRole('button', { name: /Dropbox.*скоро/ })).toBeDisabled();
  click(/Google Фото.*Подключить/);
  expect(app.get().frame.google.connected).toBe(false);
  click('Разрешить');
  expect(app.get().frame.google.connected).toBe(true);
  click('Дальше');
  expect(screen.getByText('Рамка разбирает фото и ищет лица')).toBeInTheDocument();
  await act(async () => { await vi.advanceTimersByTimeAsync(3000); });
  const names = screen.getAllByLabelText('Кто это?');
  expect(names).toHaveLength(4);
  fireEvent.change(names[0], { target: { value: 'Миша' } });
  click('Дальше');
  click('Миша');
  expect(app.get().frame.settings).toMatchObject({ name: 'Рамка бабушки', personId: 'misha' });
  expect(screen.getByRole('heading', { name: 'Рамка бабушки' })).toBeInTheDocument();
  vi.useRealTimers();
});

describe('страница рамки', () => {
  it('без сети изменение ждёт, потом применяется', async () => {
    const app = ready();
    act(() => app.dispatch({ type: 'setWorld', patch: { online: false } }));
    expect(screen.getByText('Не в сети')).toBeInTheDocument();
    await userEvent.selectOptions(screen.getByLabelText('Кого показывать на рамке?'), 'Миша');
    expect(screen.getByText('Применится, когда рамка будет в сети')).toBeInTheDocument();
    expect(app.get().frame.settings.personId).toBeNull();
    expect(screen.getByLabelText('Кого показывать на рамке?')).toHaveDisplayValue('Миша');
    act(() => app.dispatch({ type: 'setWorld', patch: { online: true } }));
    expect(app.get().frame.settings.personId).toBe('misha');
    expect(screen.queryByText('Применится, когда рамка будет в сети')).toBeNull();
  });
  it('видеопоздравление с датой', () => {
    const app = ready();
    type('От кого', 'Ани');
    fireEvent.click(screen.getByLabelText('В определённый день'));
    type('День показа', '2099-12-31');
    click('Отправить');
    expect(app.get().frame.greetings).toMatchObject([{ from: 'Ани', showOn: '2099-12-31', status: 'new' }]);
    expect(screen.getByText(/появится 31 декабря 2099/)).toBeInTheDocument();
  });
  it('отвязка предупреждает, что фото останутся', () => {
    const app = ready();
    const before = app.get().frame.media.length;
    click('Отвязать рамку');
    const dialog = screen.getByRole('dialog');
    expect(dialog).toHaveTextContent('Фото на рамке останутся');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Отвязать рамку' }));
    expect(app.get().frame.boundTo).toBeNull();
    expect(app.get().frame.media).toHaveLength(before);
  });
});

import { act, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { demoPhotos } from '../demo/photos';
import { renderApp } from '../test/render';
import { FrameApp } from './FrameApp';

const NOW = '2026-05-10T12:00:00';
const button = (name: string | RegExp) => screen.getByRole('button', { name });
beforeEach(() => { vi.useFakeTimers({ now: new Date(NOW) }); });
afterEach(() => { vi.useRealTimers(); });

const start = () => {
  const app = renderApp(<FrameApp />);
  act(() => app.dispatch({ type: 'addMedia', media: demoPhotos(NOW) }));
  fireEvent.click(screen.getByTestId('show'));
  return app;
};
const enter = () => fireEvent.click(button('Настройки'));
const isOpen = () => screen.queryByRole('heading', { name: 'Настройки' }) !== null;
const digits = (pin: string) => [...pin].forEach(d => fireEvent.click(button(d)));

describe('вход в настройки', () => {
  it('открываются одним касанием', () => { start(); enter(); expect(isOpen()).toBe(true); });
  it('с PIN: неверный не пускает, верный пускает', () => {
    const app = start();
    act(() => app.dispatch({ type: 'changeSettings', from: 'frame', patch: { pin: '1234' } }));
    enter();
    expect(isOpen()).toBe(false);
    digits('1111');
    expect(screen.getByText('PIN не подошёл')).toBeInTheDocument();
    digits('1234');
    expect(isOpen()).toBe(true);
  });
  it('доступны и на рамке без фото', () => {
    renderApp(<FrameApp />);
    enter();
    expect(isOpen()).toBe(true);
  });
});

describe('разделы настроек', () => {
  const open = () => { const app = start(); enter(); return app; };
  const page = (name: RegExp) => { fireEvent.click(button(name)); };
  it('сначала только разделы с текущими значениями, внутри – подробности', () => {
    const app = open();
    act(() => app.dispatch({ type: 'namePerson', id: 'misha', name: 'Миша' }));
    expect(button(/^Показ фото/)).toHaveTextContent('Всех, 10 с');
    expect(button(/^Ночной режим/)).toHaveTextContent('Выключен');
    expect(screen.queryByRole('radio')).toBeNull();
    page(/^Показ фото/);
    expect(screen.getByRole('heading', { name: 'Показ фото' })).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'Всех' })).toBeChecked();
    fireEvent.click(screen.getByRole('radio', { name: 'Миша' }));
    fireEvent.click(screen.getByRole('radio', { name: '30 с' }));
    expect(screen.getByRole('radio', { name: '30 с' })).toBeChecked();
    page(/^Назад$/);
    expect(isOpen()).toBe(true);
    expect(button(/^Показ фото/)).toHaveTextContent('Миша, 30 с');
    expect(app.get().portal.account).toBeNull();
    page(/^Назад$/);
    expect(screen.getByTestId('show')).toBeInTheDocument();
  });
  it('ночь включается переключателем', () => {
    const app = open();
    page(/^Ночной режим/);
    expect(screen.queryByLabelText('Погасить в')).toBeNull();
    fireEvent.click(screen.getByRole('switch'));
    expect(screen.getByRole('switch')).toBeChecked();
    fireEvent.change(screen.getByLabelText('Погасить в'), { target: { value: '22:30' } });
    expect(app.get().frame.settings.night).toMatchObject({ on: true, from: '22:30' });
    page(/^Назад$/);
    expect(button(/^Ночной режим/)).toHaveTextContent('22:30 – 07:00');
  });
  it('людей в настройках нет: их подписывают в альбомах', () => {
    open();
    expect(screen.queryByRole('button', { name: /^Люди/ })).toBeNull();
  });
  it('дату и место на фото можно убрать по отдельности', () => {
    const app = open();
    const first = { ...demoPhotos(NOW)[0], id: 'k', hash: 'k', takenAt: '2026-05-09T10:00:00', place: 'Кемер', country: 'Турция' };
    act(() => app.dispatch({ type: 'deleteMedia', ids: app.get().frame.media.map(m => m.id) }));
    act(() => app.dispatch({ type: 'addMedia', media: [first] }));
    page(/^Показ фото/);
    const date = screen.getByRole('switch', { name: 'Дата' }), place = screen.getByRole('switch', { name: 'Место' });
    expect(date).toBeChecked();
    expect(place).toBeChecked();
    fireEvent.click(date);
    page(/^Назад$/); page(/^Назад$/);
    expect(document.querySelector('.caption')).toHaveTextContent(/^Кемер, Турция$/);
    fireEvent.click(screen.getByTestId('show')); enter(); page(/^Показ фото/);
    fireEvent.click(screen.getByRole('switch', { name: 'Дата' }));
    fireEvent.click(screen.getByRole('switch', { name: 'Место' }));
    page(/^Назад$/); page(/^Назад$/);
    expect(document.querySelector('.caption')).toHaveTextContent(/^вчера$/);
    fireEvent.click(screen.getByTestId('show')); enter(); page(/^Показ фото/);
    fireEvent.click(screen.getByRole('switch', { name: 'Дата' }));
    page(/^Назад$/); page(/^Назад$/);
    expect(document.querySelector('.caption')).toBeNull();
  });
  it('можно задать и убрать PIN', () => {
    const app = open();
    page(/^PIN/);
    fireEvent.click(screen.getByRole('switch'));
    digits('4321');
    expect(app.get().frame.settings.pin).toBe('4321');
    fireEvent.click(screen.getByRole('switch'));
    expect(app.get().frame.settings.pin).toBeNull();
  });
  it.each([['gpt-6-luna', 'GPT-6 Luna'], ['gemma4:e4b', 'Gemma 4 E4B'], ['none', 'Не выбрана']] as const)('подключения: модель %s называется как у вендора', (llm, name) => {
    const app = open();
    act(() => app.dispatch({ type: 'setWorld', patch: { llm } }));
    page(/^Подключения/);
    expect(screen.getByText('Модель для поиска').parentElement).toHaveTextContent(name);
    expect(screen.getByText('Google Фото').parentElement).toHaveTextContent('Не подключено');
  });
  it('о нехватке места видно сразу в списке разделов', () => {
    const app = open();
    expect(button(/^Память/)).not.toHaveTextContent('Мало места');
    act(() => app.dispatch({ type: 'setCapacity', bytes: 1e8 }));
    expect(button(/^Память/)).toHaveTextContent('Мало места');
    page(/^Память/);
    expect(screen.getByText('Осталось мало места')).toBeInTheDocument();
  });
  it('из раздела «Память» можно выбрать фото и удалить их, потом вернуться туда же', () => {
    const app = open();
    const before = app.get().frame.media.length;
    page(/^Память/);
    page(/^Выбрать и удалить фото/);
    const tiles = screen.getAllByTestId('tile');
    fireEvent.click(tiles[0]);
    fireEvent.click(tiles[1]);
    page(/^Удалить$/);
    expect(app.get().frame.media).toHaveLength(before);
    fireEvent.click(within(screen.getByRole('alertdialog', { name: 'Удалить 2 фото?' })).getByRole('button', { name: 'Удалить' }));
    expect(app.get().frame.media).toHaveLength(before - 2);
    page(/^Назад$/);
    expect(screen.getByRole('heading', { name: 'Память' })).toBeInTheDocument();
  });
});

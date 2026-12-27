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
  it('людей можно подписать', () => {
    const app = open();
    page(/^Люди/);
    fireEvent.change(screen.getAllByLabelText('Имя')[0], { target: { value: 'Миша' } });
    expect(app.get().frame.people[0].name).toBe('Миша');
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
  it.each([['fast', 'Работают на рамке, без интернета'], ['slow', 'Работают медленно, без интернета'], ['none', /не потянет/]] as const)('умные подборки: %s', (llm, text) => {
    const app = open();
    act(() => app.dispatch({ type: 'setWorld', patch: { llm } }));
    page(/^Умные подборки/);
    expect(screen.getByText(text)).toBeInTheDocument();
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

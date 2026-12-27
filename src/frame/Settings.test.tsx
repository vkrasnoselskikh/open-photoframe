import { act, fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { demoPhotos } from '../demo/photos';
import { renderApp } from '../test/render';
import { FrameApp } from './FrameApp';

const NOW = '2026-05-10T12:00:00';
const button = (name: string | RegExp) => screen.getByRole('button', { name });
const wait = (ms: number) => act(() => { vi.advanceTimersByTime(ms); });
beforeEach(() => { vi.useFakeTimers({ now: new Date(NOW) }); });
afterEach(() => { vi.useRealTimers(); });

const start = () => {
  const app = renderApp(<FrameApp />);
  act(() => app.dispatch({ type: 'addMedia', media: demoPhotos(NOW) }));
  fireEvent.click(screen.getByTestId('show'));
  return app;
};
const hold = (ms: number) => { const gear = button('Настройки'); fireEvent.pointerDown(gear); wait(ms); fireEvent.pointerUp(gear); };
const isOpen = () => screen.queryByRole('heading', { name: 'Настройки' }) !== null;
const digits = (pin: string) => [...pin].forEach(d => fireEvent.click(button(d)));

describe('вход в настройки', () => {
  it('короткое нажатие только подсказывает', () => {
    start();
    hold(1900);
    expect(isOpen()).toBe(false);
    expect(screen.getByText('Удерживайте 2 секунды')).toBeInTheDocument();
  });
  it('удержание 2 секунды открывает', () => { start(); hold(2000); expect(isOpen()).toBe(true); });
  it('с PIN: неверный не пускает, верный пускает', () => {
    const app = start();
    act(() => app.dispatch({ type: 'changeSettings', from: 'frame', patch: { pin: '1234' } }));
    hold(2000);
    expect(isOpen()).toBe(false);
    digits('1111');
    expect(screen.getByText('PIN не подошёл')).toBeInTheDocument();
    digits('1234');
    expect(isOpen()).toBe(true);
  });
  it('доступны и на рамке без фото', () => {
    renderApp(<FrameApp />);
    hold(2000);
    expect(isOpen()).toBe(true);
  });
});

describe('настройки без аккаунта', () => {
  const open = () => { const app = start(); hold(2000); return app; };
  it('имена, кого показывать, скорость, ночь', () => {
    const app = open();
    fireEvent.change(screen.getAllByLabelText('Имя')[0], { target: { value: 'Миша' } });
    fireEvent.click(button('Миша'));
    fireEvent.click(button('30 с'));
    fireEvent.click(button('Выключено'));
    expect(app.get().frame.settings).toMatchObject({ personId: 'misha', secondsPerPhoto: 30, night: { on: true } });
    expect(app.get().portal.account).toBeNull();
  });
  it('можно задать и убрать PIN', () => {
    const app = open();
    fireEvent.click(button('Задать PIN'));
    digits('4321');
    expect(app.get().frame.settings.pin).toBe('4321');
    fireEvent.click(button('Убрать PIN'));
    expect(app.get().frame.settings.pin).toBeNull();
  });
  it.each([['fast', 'Работают на рамке, без интернета'], ['slow', 'Работают медленно, без интернета'], ['none', /не потянет/]] as const)('умные подборки: %s', (llm, text) => {
    const app = open();
    act(() => app.dispatch({ type: 'setWorld', patch: { llm } }));
    expect(screen.getByText(text)).toBeInTheDocument();
  });
  it('предупреждает, что мало места', () => {
    const app = open();
    expect(screen.queryByText('Осталось мало места')).toBeNull();
    act(() => app.dispatch({ type: 'setCapacity', bytes: 1e8 }));
    expect(screen.getByText('Осталось мало места')).toBeInTheDocument();
  });
});

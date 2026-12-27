import { act, fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { demoPhotos, demoVideo } from '../demo/photos';
import { renderApp } from '../test/render';
import { FrameApp } from './FrameApp';

const NOW = '2026-05-10T12:00:00';
const wait = (s: number) => act(() => { vi.advanceTimersByTime(s * 1000); });
const shown = () => screen.getByTestId('photo').getAttribute('data-id');
const tap = () => fireEvent.click(screen.getByTestId('show'));

beforeEach(() => { vi.useFakeTimers({ now: new Date(NOW) }); });
afterEach(() => { vi.useRealTimers(); });

const withPhotos = () => {
  const app = renderApp(<FrameApp />);
  act(() => app.dispatch({ type: 'addMedia', media: demoPhotos(NOW) }));
  return app;
};

describe('показ', () => {
  it('сам переключает фото', () => {
    withPhotos();
    const first = shown();
    wait(11);
    expect(shown()).not.toBe(first);
  });
  it('обновление часов не сбрасывает таймер показа', () => {
    withPhotos();
    const first = shown();
    for (let i = 0; i < 11; i++) wait(1);
    expect(shown()).not.toBe(first);
  });
  it('подписывает, кого показывает', () => {
    const app = withPhotos();
    act(() => app.dispatch({ type: 'namePerson', id: 'misha', name: 'Миша' }));
    act(() => app.dispatch({ type: 'changeSettings', from: 'frame', patch: { personId: 'misha' } }));
    expect(screen.getByText('Миша')).toBeInTheDocument();
  });
  it('подпись: дата, город и страна; свою страну не пишем', () => {
    const app = renderApp(<FrameApp />);
    const [one] = demoPhotos(NOW);
    act(() => app.dispatch({ type: 'addMedia', media: [{ ...one, id: 'k', hash: 'k', takenAt: '2024-07-03T10:00:00', place: 'Кемер', country: 'Турция' }] }));
    expect(screen.getByText('3 июля 2024 · Кемер, Турция')).toBeInTheDocument();
    act(() => app.dispatch({ type: 'deleteMedia', ids: ['k'] }));
    act(() => app.dispatch({ type: 'addMedia', media: [{ ...one, id: 's', hash: 's', takenAt: '2024-07-03T10:00:00', place: 'Суздаль', country: 'Россия' }] }));
    expect(screen.getByText('3 июля 2024 · Суздаль')).toBeInTheDocument();
  });
  it('касание открывает кнопки, пауза останавливает', () => {
    withPhotos();
    expect(screen.queryByRole('button', { name: 'Пауза' })).toBeNull();
    tap();
    fireEvent.click(screen.getByRole('button', { name: 'Пауза' }));
    const first = shown();
    wait(30);
    expect(shown()).toBe(first);
  });
  it('кнопки «вперёд» и «назад»', () => {
    withPhotos();
    const first = shown();
    tap();
    fireEvent.click(screen.getByRole('button', { name: 'Вперёд' }));
    expect(shown()).not.toBe(first);
    fireEvent.click(screen.getByRole('button', { name: 'Назад' }));
    expect(shown()).toBe(first);
  });
  it('новое фото показывается следующим', () => {
    const app = withPhotos();
    wait(35);
    act(() => app.dispatch({ type: 'addMedia', media: [{ ...demoPhotos(NOW)[0], id: 'fresh', hash: 'fresh', takenAt: NOW }] }));
    wait(11);
    expect(shown()).toBe('fresh');
  });
  it('без сети показ идёт, отметка об обновлении видна только с кнопками', () => {
    const app = withPhotos();
    act(() => app.dispatch({ type: 'connectGoogle' }));
    act(() => app.dispatch({ type: 'setWorld', patch: { online: false, clockOffset: 86_400_000 } }));
    expect(document.body.textContent).not.toMatch(/ошибк|нет сети|интернет|обновлено/i);
    const first = shown();
    wait(11);
    expect(shown()).not.toBe(first);
    tap();
    expect(screen.getByText('Обновлено вчера')).toBeInTheDocument();
  });
  it('незагрузившийся кадр пропускается', () => {
    const app = renderApp(<FrameApp />);
    const [a, b] = demoPhotos(NOW);
    act(() => app.dispatch({ type: 'addMedia', media: [{ ...a, id: 'broken', hash: 'broken', takenAt: NOW, src: { type: 'demo', art: '' } }, b] }));
    wait(0.1);
    expect(shown()).toBe(b.id);
  });
});

describe('рамка без фото', () => {
  it('предлагает добавить фото и не требует входа', () => {
    renderApp(<FrameApp />);
    expect(screen.getByRole('heading', { name: 'Добавьте фото' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Пропустить' }));
    expect(screen.getByRole('heading', { name: 'Добавьте фото' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Пропустить' })).toBeNull();
    expect(document.body.textContent).not.toMatch(/войти|войдите/i);
  });
});

describe('ночь', () => {
  it('экран гаснет, касание будит, через минуту гаснет снова', () => {
    const app = withPhotos();
    act(() => app.dispatch({ type: 'changeSettings', from: 'frame', patch: { night: { on: true, from: '11:00', to: '13:00' } } }));
    expect(screen.queryByTestId('photo')).toBeNull();
    fireEvent.pointerDown(screen.getByTestId('night'));
    expect(screen.getByTestId('photo')).toBeInTheDocument();
    wait(61);
    expect(screen.queryByTestId('photo')).toBeNull();
  });
});

it('забытая пауза через минуту снимается', () => {
  withPhotos();
  tap();
  fireEvent.click(screen.getByRole('button', { name: 'Пауза' }));
  const first = shown();
  wait(61);
  wait(11);
  expect(shown()).not.toBe(first);
});

it('ночь не прерывает поздравление, а утром видео не включается само', () => {
  vi.setSystemTime(new Date('2026-05-10T22:59:50'));
  const app = withPhotos();
  act(() => app.dispatch({ type: 'changeSettings', from: 'frame', patch: { night: { on: true, from: '23:00', to: '07:00' } } }));
  const media = demoVideo(NOW, 'newyear');
  act(() => app.dispatch({ type: 'signIn', via: 'google' }));
  act(() => app.dispatch({ type: 'sendGreeting', media, greeting: { id: 'g', mediaId: media.id, from: 'Аня', showOn: null, status: 'new' } }));
  fireEvent.click(screen.getByRole('button', { name: 'Смотреть' }));
  wait(15);
  expect(screen.getByTestId('video')).toBeInTheDocument();
  wait(30);
  expect(screen.getByTestId('night')).toBeInTheDocument();
  vi.setSystemTime(new Date('2026-05-11T07:01:00'));
  wait(6);
  expect(screen.queryByTestId('night')).toBeNull();
  expect(screen.queryByTestId('video')).toBeNull();
});

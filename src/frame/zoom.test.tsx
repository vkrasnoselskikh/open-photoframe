import { act, fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { demoPhotos, demoVideo } from '../demo/photos';
import type { Media } from '../domain/types';
import { renderApp } from '../test/render';
import { FrameApp } from './FrameApp';
import { Viewer } from './Viewer';

const NOW = '2026-05-10T12:00:00';
beforeEach(() => {
  vi.useFakeTimers({ now: new Date(NOW) });
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({ left: 0, top: 0, width: 1000, height: 800, right: 1000, bottom: 800, x: 0, y: 0, toJSON() {} });
});
afterEach(() => { vi.restoreAllMocks(); vi.useRealTimers(); });

const at = (pointerId: number, clientX: number, clientY: number) => ({ pointerId, clientX, clientY });
/** Два пальца разводят или сводят по горизонтали вокруг середины. */
const pinch = (el: Element, from: number, to: number, [x, y] = [500, 400]) => {
  fireEvent.pointerDown(el, at(1, x - from / 2, y)); fireEvent.pointerDown(el, at(2, x + from / 2, y));
  fireEvent.pointerMove(el, at(1, x - to / 2, y)); fireEvent.pointerMove(el, at(2, x + to / 2, y));
  fireEvent.pointerUp(el, at(1, x - to / 2, y)); fireEvent.pointerUp(el, at(2, x + to / 2, y)); fireEvent.click(el);
};
const drag = (el: Element, dx: number, dy = 0) => { fireEvent.pointerDown(el, at(1, 500, 400)); fireEvent.pointerMove(el, at(1, 500 + dx, 400 + dy)); fireEvent.pointerUp(el, at(1, 500 + dx, 400 + dy)); fireEvent.click(el); };
const tap = (el: Element, x = 500, y = 400) => { fireEvent.pointerDown(el, at(1, x, y)); fireEvent.pointerUp(el, at(1, x, y)); fireEvent.click(el); };
const view = () => (document.querySelector('.zoom') as HTMLElement).style.transform;
const wait = (s: number) => act(() => { vi.advanceTimersByTime(s * 1000); });

describe('в просмотре', () => {
  const open = (media: Media[] = demoPhotos(NOW).slice(0, 3)) => {
    const app = renderApp(<Viewer media={media} startId={media[0].id} onClose={() => {}} onPlaying={() => {}} />);
    act(() => { app.dispatch({ type: 'addMedia', media }); });
    return { el: screen.getByTestId('viewer'), id: () => screen.getByTestId('viewer').getAttribute('data-id'), media };
  };
  it('двумя пальцами фото приближается вокруг того места, где пальцы', () => {
    const { el, id, media } = open();
    pinch(el, 100, 200);
    expect(view()).toBe('translate(-500px, -400px) scale(2)');
    expect(id()).toBe(media[0].id);
  });
  it('не больше пяти раз и не меньше целого фото', () => {
    const { el } = open();
    pinch(el, 100, 900);
    expect(view()).toContain('scale(5)');
    pinch(el, 900, 50);
    expect(view()).toBe('translate(0px) scale(1)');
  });
  it('приближённое двигается пальцем до края и не листается', () => {
    const { el, id, media } = open();
    pinch(el, 100, 200);
    drag(el, -100, 50);
    expect(view()).toBe('translate(-600px, -350px) scale(2)');
    drag(el, -900);
    expect(view()).toBe('translate(-1000px, -350px) scale(2)');
    expect(id()).toBe(media[0].id);
  });
  it('двойное касание приближает и возвращает', () => {
    const { el } = open();
    tap(el, 0, 0); tap(el, 0, 0);
    expect(view()).toBe('translate(0px) scale(2.5)');
    wait(1);
    tap(el); tap(el);
    expect(view()).toContain('scale(1)');
  });
  it('следующее фото открывается целиком, листание снова работает', () => {
    const { el, id, media } = open();
    pinch(el, 100, 200);
    fireEvent.click(screen.getByRole('button', { name: 'Следующее' }));
    expect(view()).toContain('scale(1)');
    drag(el, -200);
    expect(id()).toBe(media[2].id);
  });
  it('быстрые нажатия на кнопку листают, а не приближают', () => {
    const { id, media } = open();
    const next = screen.getByRole('button', { name: 'Следующее' });
    tap(next); tap(next);
    expect(id()).toBe(media[2].id);
    expect(view()).toContain('scale(1)');
  });
  it('видео не приближается', () => {
    const { el } = open([demoVideo(NOW, 'newyear')]);
    pinch(el, 100, 200);
    expect(document.querySelector('.zoom')).toBeNull();
  });
});

describe('в показе', () => {
  const start = () => { const app = renderApp(<FrameApp />); act(() => { app.dispatch({ type: 'addMedia', media: demoPhotos(NOW) }); }); return screen.getByTestId('show'); };
  const shown = () => screen.getByTestId('photo').getAttribute('data-id');
  it('приближённое фото не сменяется, кнопки не выскакивают; забытое через минуту возвращается', () => {
    const el = start();
    const first = shown();
    pinch(el, 100, 200);
    expect(view()).toContain('scale(2)');
    expect(screen.queryByRole('button', { name: 'Фотографии' })).toBeNull();
    wait(30);
    expect(shown()).toBe(first);
    wait(31);
    expect(view()).toContain('scale(1)');
    wait(10);
    expect(shown()).not.toBe(first);
  });
});

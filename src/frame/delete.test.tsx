import { act, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { demoPhotos } from '../demo/photos';
import { newestFirst } from '../domain/selectors';
import type { Media } from '../domain/types';
import { renderApp } from '../test/render';
import { FrameApp } from './FrameApp';

const NOW = '2026-05-10T12:00:00';
beforeEach(() => { vi.useFakeTimers({ now: new Date(NOW) }); });
afterEach(() => { vi.useRealTimers(); });
const click = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
const wait = (s: number) => act(() => { vi.advanceTimersByTime(s * 1000); });
const tile = (i: number) => fireEvent.click(screen.getAllByTestId('tile')[i]);
const shown = () => screen.getByTestId('photo').getAttribute('data-id');
const viewed = () => screen.getByTestId('viewer').getAttribute('data-id');
const answer = (name: string) => fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name }));
// Без папок и людей: так выглядят фото, добавленные файлами или через «Поделиться».
const loose = (n: number): Media[] => newestFirst(demoPhotos(NOW)).slice(0, n).map(m => ({ ...m, folder: undefined, personIds: [] }));
const start = (n: number) => {
  const app = renderApp(<FrameApp />, { kiosk: true });
  act(() => { app.dispatch({ type: 'addMedia', media: loose(n) }); });
  fireEvent.click(screen.getByTestId('show'));
  return { ids: () => app.get().frame.media.map(m => m.id), all: loose(n).map(m => m.id) };
};

it('фото без альбома видны во вкладке «Фото»', () => {
  start(3);
  click('Фотографии');
  expect(screen.getByRole('tab', { name: 'Фото' })).toHaveAttribute('aria-selected', 'true');
  expect(screen.getAllByTestId('tile')).toHaveLength(3);
});

it('прямо из показа: спрашивает, удаляет именно то фото, показ идёт дальше без повтора', () => {
  const { ids, all } = start(4);
  expect(shown()).toBe(all[0]);
  click('Удалить фото');
  wait(30);
  expect(shown()).toBe(all[0]);
  answer('Удалить');
  expect(ids()).toEqual(all.slice(1));
  expect(shown()).toBe(all[1]);
  wait(10);
  expect(shown()).toBe(all[2]);
});

it('«Отмена» ничего не удаляет, забытый вопрос не останавливает показ', () => {
  const { ids, all } = start(3);
  click('Удалить фото');
  answer('Отмена');
  expect(ids()).toEqual(all);
  click('Удалить фото');
  wait(61);
  expect(screen.queryByRole('alertdialog')).toBeNull();
  wait(10);
  expect(shown()).not.toBe(all[0]);
  expect(ids()).toEqual(all);
});

it('удалили последнее фото – рамка предлагает добавить новые', () => {
  start(1);
  click('Удалить фото');
  answer('Удалить');
  expect(screen.getByRole('heading', { name: 'Добавьте фото' })).toBeInTheDocument();
});

it('в просмотре после удаления открывается соседнее, после последнего – список', () => {
  const { ids, all } = start(3);
  click('Фотографии');
  tile(1);
  click('Удалить');
  answer('Удалить');
  expect(viewed()).toBe(all[2]);
  click('Удалить');
  answer('Удалить');
  expect(viewed()).toBe(all[0]);
  click('Удалить');
  answer('Удалить');
  expect(screen.queryByTestId('viewer')).toBeNull();
  expect(ids()).toEqual([]);
});

it('удалённое из найденного пропадает из результатов', () => {
  const { all } = start(3);
  click('Фотографии');
  click('Найти');
  fireEvent.click(screen.getAllByTestId('hint')[0]);
  const found = screen.getAllByTestId('tile').length;
  tile(0);
  click('Удалить');
  answer('Удалить');
  if (screen.queryByTestId('viewer')) click('Закрыть');
  expect(screen.queryAllByTestId('tile')).toHaveLength(found - 1);
  expect(all).toHaveLength(3);
});

it('несколько сразу: выбрать, снять выбор, выбрать все, отменить', () => {
  const { ids, all } = start(4);
  click('Фотографии');
  click('Выбрать');
  expect(screen.getByRole('button', { name: 'Удалить' })).toBeDisabled();
  tile(0); tile(2); tile(0);
  expect(screen.getByRole('heading', { name: 'Выбрано: 1' })).toBeInTheDocument();
  expect(screen.queryByTestId('viewer')).toBeNull();
  click('Удалить');
  answer('Удалить');
  expect(ids()).toEqual([all[0], all[1], all[3]]);
  click('Выбрать');
  click('Выбрать все');
  expect(screen.getByRole('heading', { name: 'Выбрано: 3' })).toBeInTheDocument();
  click('Отмена');
  tile(0);
  expect(viewed()).toBe(all[0]);
});

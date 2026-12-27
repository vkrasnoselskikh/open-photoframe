import { act, fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { demoPhotos } from '../demo/photos';
import type { Llm } from '../services/types';
import { renderApp } from '../test/render';
import { Ask } from './Ask';
import type { LlmId } from '../domain/types';

const NOW = '2026-12-27T12:00:00';
const wait = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
beforeEach(() => { vi.useFakeTimers({ now: new Date(NOW) }); });
afterEach(() => { vi.useRealTimers(); });

const setup = (o: { llm?: LlmId; online?: boolean; custom?: Llm } = {}) => {
  const onWatch = vi.fn();
  const app = renderApp(<Ask onClose={() => {}} onWatch={onWatch} onPlaying={() => {}} llm={o.custom} />);
  act(() => app.dispatch({ type: 'addMedia', media: demoPhotos(NOW) }));
  act(() => app.dispatch({ type: 'namePerson', id: 'misha', name: 'Миша' }));
  act(() => app.dispatch({ type: 'setWorld', patch: { llm: o.llm ?? 'gpt-6-luna', online: o.online ?? true } }));
  return { app, onWatch };
};
const ask = (q: string) => { fireEvent.change(screen.getByRole('textbox', { name: 'Что найти' }), { target: { value: q } }); fireEvent.click(screen.getByRole('button', { name: 'Найти' })); };
const count = () => screen.getAllByTestId('tile').length;

describe('подборка', () => {
  it('результат сразу, потом уточнение', async () => {
    setup();
    ask('собери нашу свадьбу');
    expect(count()).toBe(4);
    expect(screen.getByText('Уточняю…')).toBeInTheDocument();
    await wait(2100);
    expect(screen.queryByText('Уточняю…')).toBeNull();
    expect(count()).toBe(4);
  });
  it('без интернета модель не ждём: остаётся простой поиск', () => {
    setup({ online: false });
    ask('собери нашу свадьбу');
    expect(count()).toBe(4);
    expect(screen.queryByText('Уточняю…')).toBeNull();
  });
  it('простой поиск не понял, модель поняла; «не нашлось» раньше времени не показываем', async () => {
    setup();
    ask('где мы купались');
    expect(screen.queryByText('Таких фото не нашлось')).toBeNull();
    expect(screen.getByText('Думаю…')).toBeInTheDocument();
    await wait(2100);
    expect(count()).toBe(6);
  });
  it('открытое фото не закрывается, когда модель ответила', async () => {
    setup();
    ask('Миша');
    fireEvent.click(screen.getAllByTestId('tile')[0]);
    const id = screen.getByTestId('viewer').getAttribute('data-id');
    await wait(2100);
    expect(screen.getByTestId('viewer').getAttribute('data-id')).toBe(id);
  });
  it('поздний ответ на прежнюю фразу не портит новую', async () => {
    const replies: ((f: null) => void)[] = [];
    const custom: Llm = { toFilter: () => new Promise(r => { replies.push(r); }) };
    setup({ custom });
    ask('где мы купались');
    ask('собери нашу свадьбу');
    await act(async () => { replies[0](null); });
    expect(count()).toBe(4);
    expect(screen.getByText('Уточняю…')).toBeInTheDocument();
  });
  it('модели нет – простой поиск работает без пометки', () => {
    setup({ llm: 'none' });
    ask('собери нашу свадьбу');
    expect(count()).toBe(4);
    expect(screen.queryByText('Уточняю…')).toBeNull();
  });
  it.each([['молчит', () => new Promise<null>(() => {})], ['сломалась', () => Promise.reject(new Error('x'))]])('модель %s – результат остаётся, ошибки нет', async (_, toFilter) => {
    setup({ custom: { toFilter } });
    ask('собери нашу свадьбу');
    await wait(30_100);
    expect(count()).toBe(4);
    expect(screen.queryByText('Уточняю…')).toBeNull();
    expect(document.body.textContent).not.toMatch(/ошибк/i);
  });
  it('ничего не нашлось – три подсказки, каждая работает', () => {
    setup({ llm: 'none' });
    ask('абракадабра');
    expect(screen.getByText('Таких фото не нашлось')).toBeInTheDocument();
    const hints = screen.getAllByTestId('hint');
    expect(hints).toHaveLength(3);
    fireEvent.click(hints[0]);
    expect(count()).toBeGreaterThan(0);
  });
  it('можно показать и сохранить под своим именем', () => {
    const { app, onWatch } = setup({ llm: 'none' });
    ask('собери нашу свадьбу');
    fireEvent.click(screen.getByRole('button', { name: 'Сохранить как альбом' }));
    fireEvent.change(screen.getByLabelText('Название альбома'), { target: { value: 'Наша свадьба' } });
    fireEvent.click(screen.getByRole('button', { name: 'Сохранить' }));
    expect(app.get().frame.albums.find(a => a.name === 'Наша свадьба')).toMatchObject({ origin: 'ask', mediaIds: expect.any(Array) });
    expect(screen.getByText('Альбом сохранён')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Показать' }));
    expect(onWatch.mock.calls[0][1]).toHaveLength(4);
  });
});

it('поиск только текстом: микрофона нет и в прототипе', () => {
  setup();
  expect(screen.getByRole('heading', { name: 'Найти фото' })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /Сказать/ })).toBeNull();
});
it('находит по стране, а не только по городу', () => {
  const { app } = setup({ llm: 'none' });
  act(() => app.dispatch({ type: 'addMedia', media: [{ ...demoPhotos(NOW)[0], id: 'k', hash: 'k', place: 'Кемер', country: 'Турция' }] }));
  ask('как мы были в Турции');
  expect(count()).toBe(1);
  ask('Кемер');
  expect(count()).toBe(1);
});

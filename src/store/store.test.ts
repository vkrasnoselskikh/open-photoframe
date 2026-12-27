import { afterEach, expect, it, vi } from 'vitest';
import { createStore, type Store } from './store';
import { clearBlobs, getBlob, putBlob } from './blobs';

const open: Store[] = [];
const make = (name: string) => { const s = createStore(name); open.push(s); return s; };
afterEach(() => open.splice(0).forEach(s => s.close()));

it('действие в одной вкладке видно в другой и в открытой позже', async () => {
  const a = make('t1');
  const b = make('t1');
  a.dispatch({ type: 'finishOnboarding' });
  await vi.waitFor(() => expect(b.get().frame.onboarded).toBe(true));
  expect(make('t1').get().frame.onboarded).toBe(true);
});

it('испорченное сохранение не мешает открыть прототип', () => {
  localStorage.setItem('t2', '{сломано');
  expect(make('t2').get().frame.onboarded).toBe(false);
});

it('перемотка даты сдвигает «сегодня»', () => {
  const s = make('t3');
  s.dispatch({ type: 'setWorld', patch: { clockOffset: 5 * 86_400_000 } });
  expect(Date.parse(s.get().world.now) - Date.now()).toBeGreaterThan(4.9 * 86_400_000);
});

it('хранит файлы', async () => {
  await putBlob('k', new Blob(['x']));
  expect(await getBlob('k')).toBeDefined();
  await clearBlobs();
  expect(await getBlob('k')).toBeUndefined();
});

import { act, fireEvent, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { useIdle } from './useIdle';

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });
const wait = (s: number) => act(() => { vi.advanceTimersByTime(s * 1000); });

it('срабатывает через 60 с после последнего касания', () => {
  const idle = vi.fn();
  renderHook(() => useIdle(60_000, true, idle));
  wait(59);
  fireEvent.pointerDown(window);
  wait(59);
  expect(idle).not.toHaveBeenCalled();
  wait(1);
  expect(idle).toHaveBeenCalledOnce();
});
it('не срабатывает, пока идёт загрузка или видео', () => {
  const idle = vi.fn();
  renderHook(() => useIdle(60_000, false, idle));
  wait(300);
  expect(idle).not.toHaveBeenCalled();
});

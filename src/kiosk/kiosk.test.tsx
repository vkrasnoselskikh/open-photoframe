import { act, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { FrameApp } from '../frame/FrameApp';
import { Settings } from '../frame/Settings';
import { renderApp } from '../test/render';

afterEach(() => { vi.unstubAllGlobals(); });

it('экран не гаснет, запрет обновляется после возвращения к рамке', async () => {
  const locks: { released: boolean; release: () => Promise<void> }[] = [];
  const request = vi.fn(async () => { const lock = { released: false, release: async () => { lock.released = true; } }; locks.push(lock); return lock; });
  vi.stubGlobal('navigator', Object.assign(Object.create(navigator), { wakeLock: { request } }));
  renderApp(<FrameApp />, { kiosk: true });
  await vi.waitFor(() => expect(locks).toHaveLength(1));
  locks[0].released = true;
  act(() => { document.dispatchEvent(new Event('visibilitychange')); });
  await vi.waitFor(() => expect(locks).toHaveLength(2));
});

it('кнопка установки есть, только когда браузер её разрешил', () => {
  renderApp(<Settings onClose={() => {}} onWatch={() => {}} onPlaying={() => {}} onBusy={() => {}} />, { kiosk: true });
  expect(screen.queryByRole('button', { name: /^Установить приложение/ })).toBeNull();
  const prompt = vi.fn(async () => {});
  act(() => { window.dispatchEvent(Object.assign(new Event('beforeinstallprompt'), { prompt })); });
  act(() => screen.getByRole('button', { name: /^Установить приложение/ }).click());
  expect(prompt).toHaveBeenCalled();
});

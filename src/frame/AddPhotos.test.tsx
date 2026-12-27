import { act, fireEvent, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { openDevice } from '../services/device';
import { renderApp } from '../test/render';
import { FrameApp } from './FrameApp';

const button = (name: RegExp) => screen.getByRole('button', { name });

describe('добавить фото', () => {
  it('показывает способы и честно говорит об ограничениях', () => {
    renderApp(<FrameApp />);
    expect(button(/Флешка/)).toBeEnabled();
    expect(button(/С телефона/)).toBeEnabled();
    expect(button(/Bluetooth.*только Android/)).toBeEnabled();
    expect(button(/AirDrop.*эксперимент/)).toBeDisabled();
  });

  it('демо-флешка: замечена, скопирована, показ начался', async () => {
    const app = renderApp(<FrameApp />);
    const panel = openDevice();
    panel.send({ type: 'usb', demo: true });
    expect(await screen.findByRole('heading', { name: /На флешке \d+ фото/ })).toBeInTheDocument();
    await userEvent.click(button(/Скопировать все/));
    expect(await screen.findByRole('heading', { name: /Готово/ }, { timeout: 4000 })).toBeInTheDocument();
    expect(app.get().frame.media.length).toBeGreaterThan(10);
    await userEvent.click(button(/Смотреть/));
    expect(screen.getByTestId('photo')).toBeInTheDocument();
    panel.close();
  });

  it('когда память заполнена, говорит, сколько поместилось', async () => {
    const app = renderApp(<FrameApp />);
    const panel = openDevice();
    const real = Storage.prototype.setItem;
    const limit = JSON.stringify(app.get()).length + 4_000;
    const spy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, k, v) {
      if (v.length > limit) throw new DOMException('', 'QuotaExceededError');
      real.call(this, k, v);
    });
    try {
      panel.send({ type: 'usb', demo: true });
      await userEvent.click(await screen.findByRole('button', { name: /Скопировать все/ }));
      const title = await screen.findByRole('heading', { name: /Место на рамке закончилось/ }, { timeout: 4000 });
      const n = app.get().frame.media.length;
      expect(n).toBeGreaterThan(0);
      expect(title).toHaveTextContent(`Поместилось: ${n}`);
    } finally { spy.mockRestore(); panel.close(); }
  });

  it('можно скопировать одну папку', async () => {
    const app = renderApp(<FrameApp />);
    const panel = openDevice();
    panel.send({ type: 'usb', demo: true });
    await userEvent.click(await screen.findByRole('button', { name: /^Дача/ }));
    await screen.findByRole('heading', { name: /Готово/ }, { timeout: 4000 });
    expect(new Set(app.get().frame.media.map(m => m.folder))).toEqual(new Set(['Дача']));
    panel.close();
  });

  it('на пустой флешке говорит, что фото нет', async () => {
    renderApp(<FrameApp />);
    await userEvent.click(button(/Флешка/));
    await userEvent.upload(document.querySelector<HTMLInputElement>('input[type=file]')!, new File(['x'], 'readme.txt', { type: 'text/plain' }));
    expect(await screen.findByRole('heading', { name: 'На флешке нет фото и видео' })).toBeInTheDocument();
  });

  it('фото с телефона видны на рамке', () => {
    const app = renderApp(<FrameApp />);
    fireEvent.click(button(/С телефона/));
    expect(screen.getByRole('img', { name: /QR/ })).toBeInTheDocument();
    act(() => app.dispatch({ type: 'addMedia', media: [{ id: 'p', kind: 'photo', src: { type: 'demo', art: 'park::1:winter' }, takenAt: null, addedAt: '', topics: [], personIds: [], source: 'phone', hash: 'p', bytes: 1 }] }));
    expect(screen.getByText('Получено: 1 фото')).toBeInTheDocument();
  });

  it('код облака меняется, когда истёк', () => {
    vi.useFakeTimers();
    const app = renderApp(<FrameApp />);
    fireEvent.click(button(/Подключить облако/));
    const code = app.get().frame.bindCode!.code;
    expect(code).toMatch(/^\d{6}$/);
    act(() => { vi.advanceTimersByTime(10 * 60_000 + 6_000); });
    expect(app.get().frame.bindCode!.code).not.toBe(code);
    vi.useRealTimers();
  });
});

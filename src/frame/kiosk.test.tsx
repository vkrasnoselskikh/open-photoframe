import { act, fireEvent, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import { demoPhotos } from '../demo/photos';
import { renderApp } from '../test/render';
import { AddPhotos } from './AddPhotos';
import { Ask } from './Ask';
import { FrameApp } from './FrameApp';
import { Library } from './Library';
import { Settings } from './Settings';

const nop = () => {};
const kiosk = { kiosk: true };
const buttons = () => screen.getAllByRole('button').map(b => b.textContent);

it('на рамке только те способы добавить фото, которые работают', () => {
  renderApp(<FrameApp />, kiosk);
  const ways = [...document.querySelectorAll('.way')].map(w => w.firstElementChild!.nextSibling!.textContent);
  expect(ways).toEqual(['Флешка', 'Выбрать файлы', 'Поделиться']);
});

it('«Выбрать файлы» сразу открывает выбор, а не папку', async () => {
  renderApp(<FrameApp />, kiosk);
  const input = document.querySelector<HTMLInputElement>('input[type=file]')!;
  const click = vi.spyOn(input, 'click');
  await userEvent.click(screen.getByRole('button', { name: /Выбрать файлы/ }));
  expect(click).toHaveBeenCalled();
  await userEvent.upload(input, [new File(['1'], '1.jpg', { type: 'image/jpeg' }), new File(['2'], '2.jpg', { type: 'image/jpeg' })]);
  expect(await screen.findByRole('heading', { name: 'Выбрано 2 файла' })).toBeInTheDocument();
});

it('флешку предлагает выбрать, а не обещает найти сама', () => {
  renderApp(<AddPhotos usb={null} onUsb={nop} onBusy={nop} onOpen={nop} onClose={null} />, kiosk);
  fireEvent.click(screen.getByRole('button', { name: /Флешка/ }));
  expect(screen.queryByText('Рамка сама найдёт на ней фото')).toBeNull();
  expect(screen.getByRole('button', { name: 'Выбрать папку' })).toBeInTheDocument();
});

it('запрос: клавиатура и мгновенный ответ, без микрофона и «Уточняю…»', () => {
  const app = renderApp(<Ask onClose={nop} onWatch={nop} onPlaying={nop} />, kiosk);
  act(() => { app.dispatch({ type: 'addMedia', media: demoPhotos('2026-05-10T12:00:00') }); });
  expect(buttons()).not.toContain('Сказать');
  expect(screen.queryByRole('button', { name: 'Сказать' })).toBeNull();
  fireEvent.change(screen.getByRole('textbox'), { target: { value: 'свадьба' } });
  fireEvent.click(screen.getByRole('button', { name: 'Найти' }));
  expect(screen.getByText('Нашлось: 4 фото')).toBeInTheDocument();
  expect(screen.queryByText('Уточняю…')).toBeNull();
  expect(screen.queryByRole('button', { name: 'Сказать' })).toBeNull();
});

it('в настройках нет кабинета и умных подборок, есть правда о хранилище', async () => {
  vi.stubGlobal('navigator', Object.assign(Object.create(navigator), { storageBuckets: {
    open: async () => ({ indexedDB, estimate: async () => ({ usage: 95e8, quota: 1e10 }), persisted: async () => false }),
  } }));
  const { useBucket } = await import('../store/blobs');
  useBucket('settings-test');
  try {
    renderApp(<Settings onClose={nop} />, kiosk);
    expect(await screen.findByText('Занято 9,5 ГБ из 10 ГБ')).toBeInTheDocument();
    expect(screen.getByText('Осталось мало места')).toBeInTheDocument();
    expect(screen.getByText(/Браузер может стереть фото/)).toBeInTheDocument();
    expect(screen.queryByText('Кабинет и облака')).toBeNull();
    expect(screen.queryByText('Умные подборки')).toBeNull();
  } finally { vi.unstubAllGlobals(); useBucket('photos'); }
});

it('не обещает найти людей сама', () => {
  renderApp(<Library onClose={nop} onWatch={nop} onPlaying={nop} />, kiosk);
  expect(screen.queryByText(/Рамка найдёт людей/)).toBeNull();
  expect(screen.getByText(/Отметить человека/)).toBeInTheDocument();
});

import { act, fireEvent, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import { demoPhotos } from '../demo/photos';
import { renderApp } from '../test/render';
import { demoVideo } from '../demo/photos';
import { openDevice } from '../services/device';
import { AddPhotos } from './AddPhotos';
import { Ask } from './Ask';
import { FrameApp } from './FrameApp';
import { Library } from './Library';
import { Settings } from './Settings';

const nop = () => {};
const kiosk = { kiosk: true };
const buttons = () => screen.getAllByRole('button').map(b => b.textContent);

it('на рамке видно и облако, но с пометкой «скоро» и без выдуманного кода', () => {
  renderApp(<FrameApp />, kiosk);
  expect(screen.getAllByText('скоро')).toHaveLength(1);
  const ways = [...document.querySelectorAll('.way')].map(w => w.firstElementChild!.nextSibling!.textContent);
  expect(ways).toEqual(['Флешка', 'Выбрать файлы', 'Поделиться', 'Из облака']);
  fireEvent.click(screen.getByRole('button', { name: /Из облака.*скоро/ }));
  expect(screen.getByRole('heading', { name: 'Фото из облака' })).toBeInTheDocument();
  expect(screen.getByText(/ещё не готово/)).toBeInTheDocument();
  expect(document.querySelector('.code')).toBeNull();
  expect(screen.queryByRole('link')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Назад' }));
  expect(screen.getByRole('heading', { name: 'Добавьте фото' })).toBeInTheDocument();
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

it('в настройках подключения честно помечены «скоро», есть правда о хранилище', async () => {
  vi.stubGlobal('navigator', Object.assign(Object.create(navigator), { storageBuckets: {
    open: async () => ({ indexedDB, estimate: async () => ({ usage: 95e8, quota: 1e10 }), persisted: async () => false }),
  } }));
  const { useBucket } = await import('../store/blobs');
  useBucket('settings-test');
  try {
    renderApp(<Settings onClose={nop} onWatch={nop} onPlaying={nop} onBusy={() => {}} />, kiosk);
    expect(await screen.findByText('Мало места')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /^Подключения.*скоро/ }));
    expect(screen.getByText('Google Фото').parentElement).toHaveTextContent('скоро');
    expect(screen.getByText('Модель для поиска').parentElement).toHaveTextContent('скоро');
    expect(document.querySelector('.code')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Назад' }));
    fireEvent.click(screen.getByRole('button', { name: /^Память/ }));
    expect(await screen.findByText('Занято 9,5 ГБ из 10 ГБ')).toBeInTheDocument();
    expect(screen.getByText('Осталось мало места')).toBeInTheDocument();
    expect(screen.getByText(/Браузер может стереть фото/)).toBeInTheDocument();
  } finally { vi.unstubAllGlobals(); useBucket('photos'); }
});

it('не обещает найти людей сама', () => {
  renderApp(<Library onClose={nop} onWatch={nop} onPlaying={nop} />, kiosk);
  expect(screen.queryByText(/Рамка найдёт людей/)).toBeNull();
  fireEvent.click(screen.getByRole('tab', { name: 'Подборки' }));
  expect(screen.getByText(/Отметить человека/)).toBeInTheDocument();
});

const jpg = (n: number) => new File([`${n}`], `${n}.jpg`, { type: 'image/jpeg' });
const wait = (s: number) => act(() => { vi.advanceTimersByTime(s * 1000); });
const show = () => { const app = renderApp(<FrameApp />, kiosk); act(() => { app.dispatch({ type: 'addMedia', media: demoPhotos('2026-05-10T12:00:00') }); }); fireEvent.click(screen.getByTestId('show')); fireEvent.click(screen.getByRole('button', { name: 'Фотографии' })); fireEvent.click(screen.getByRole('button', { name: 'Добавить' })); };

it('пока открыт выбор файлов, рамка ждёт; после отмены возвращается к показу', () => {
  vi.useFakeTimers();
  try {
    show();
    const input = () => document.querySelector<HTMLInputElement>('input[type=file]')!;
    fireEvent.click(screen.getByRole('button', { name: /Выбрать файлы/ }));
    wait(300);
    fireEvent.change(input(), { target: { files: [jpg(1), jpg(2)] } });
    expect(screen.getByRole('heading', { name: 'Выбрано 2 файла' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Назад' }));
    fireEvent.click(screen.getByRole('button', { name: /Флешка/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Выбрать папку' }));
    wait(300);
    fireEvent(input(), new Event('cancel'));
    wait(61);
    expect(screen.getByTestId('show')).toBeInTheDocument();
  } finally { vi.useRealTimers(); }
});

it('кнопки отладки не действуют на настоящую рамку', async () => {
  renderApp(<FrameApp />, kiosk);
  const panel = openDevice();
  panel.send({ type: 'usb', demo: true });
  await new Promise(r => setTimeout(r, 50));
  expect(screen.queryByRole('heading', { name: /На флешке/ })).toBeNull();
  panel.close();
});

it('рамку, на которой только видео, можно смотреть', () => {
  const app = renderApp(<FrameApp />, kiosk);
  act(() => { app.dispatch({ type: 'addMedia', media: [demoVideo('2026-05-10T12:00:00', 'newyear')] }); });
  fireEvent.click(screen.getByRole('button', { name: 'Смотреть видео' }));
  expect(screen.getAllByTestId('tile')).toHaveLength(1);
});

it('говорит, что прошлое копирование прервалось, пока это не подтвердят', () => {
  localStorage.setItem('photoframe-copying', '1');
  renderApp(<FrameApp />, kiosk);
  expect(screen.getByRole('heading', { name: 'Копирование прервалось' })).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Понятно' }));
  expect(screen.queryByRole('heading', { name: 'Копирование прервалось' })).toBeNull();
  expect(localStorage.getItem('photoframe-copying')).toBeNull();
});

it('говорит, что присланные фото не поместились', () => {
  history.replaceState(null, '', '/?share=failed');
  renderApp(<FrameApp />, kiosk);
  expect(screen.getByRole('heading', { name: 'Не удалось принять фото' })).toBeInTheDocument();
  expect(location.search).toBe('');
});

it.each([[false, 1], [true, 0]])('присланные фото забирает из очереди, только если поместились (нет места: %s)', async (full, calls) => {
  const done = vi.fn(async () => {});
  const app = renderApp(<AddPhotos usb={{ files: [{ file: new File(['x'], 'a.txt', { type: 'text/plain' }), path: 'a.txt' }, { file: jpg(1), path: '1.jpg' }], from: 'share', done }} onUsb={nop} onBusy={nop} onOpen={nop} onClose={null} decode={async () => true} put={async () => { if (full) throw new DOMException('', 'QuotaExceededError'); }} />, kiosk);
  await screen.findByRole('heading', { name: full ? /Место на рамке закончилось/ : /Готово: 1/ });
  expect(done).toHaveBeenCalledTimes(calls);
  expect(app.get().frame.media).toHaveLength(calls);
});

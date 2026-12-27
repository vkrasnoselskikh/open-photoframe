import { act, fireEvent, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { demoPhotos, demoVideo } from '../demo/photos';
import { renderApp } from '../test/render';
import { FrameApp } from './FrameApp';

const NOW = '2026-12-27T12:00:00';
const click = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
const open = () => {
  const app = renderApp(<FrameApp />);
  act(() => app.dispatch({ type: 'addMedia', media: demoPhotos(NOW) }));
  fireEvent.click(screen.getByTestId('show'));
  return app;
};
const library = () => { const app = open(); click('Альбомы'); return app; };
const tab = (name: string) => fireEvent.click(screen.getByRole('tab', { name }));
const viewed = () => screen.getByTestId('viewer').getAttribute('data-id');

describe('альбомы', () => {
  it('люди без имени подписаны «Кто это?», названные – по имени', () => {
    const app = library();
    tab('Люди');
    expect(screen.getAllByRole('button', { name: /Кто это\?/ })).toHaveLength(4);
    act(() => app.dispatch({ type: 'namePerson', id: 'misha', name: 'Миша' }));
    expect(screen.getByRole('button', { name: /Миша/ })).toBeInTheDocument();
  });
  it('человека подписывают прямо здесь, внутри его фото', () => {
    const app = library();
    tab('Люди');
    fireEvent.click(screen.getAllByRole('button', { name: /Кто это\?/ })[0]);
    fireEvent.change(screen.getByLabelText('Имя'), { target: { value: 'Миша' } });
    expect(screen.getByRole('heading', { name: 'Миша' })).toBeInTheDocument();
    expect(app.get().frame.people.filter(p => p.name === 'Миша')).toHaveLength(1);
  });
  it('папки видны как альбомы, показ альбома проходит один круг и возвращается к свежим', () => {
    vi.useFakeTimers();
    library();
    tab('Альбомы');
    click(/Дача/);
    click('Включить показ');
    expect(screen.getByText('Дача', { selector: '.caption-title' })).toBeInTheDocument();
    for (let i = 0; i < 6; i++) act(() => { vi.advanceTimersByTime(10_000); });
    expect(screen.queryByText('Дача', { selector: '.caption-title' })).toBeNull();
    vi.useRealTimers();
  });
});

describe('просмотр', () => {
  const openDacha = () => { const app = library(); tab('Альбомы'); click(/Дача/); fireEvent.click(screen.getAllByTestId('tile')[0]); return app; };
  it('листается кнопками и пальцем, на краях кнопка неактивна', () => {
    openDacha();
    const first = viewed();
    expect(screen.getByRole('button', { name: 'Предыдущее' })).toBeDisabled();
    click('Следующее');
    expect(viewed()).not.toBe(first);
    const el = screen.getByTestId('viewer');
    fireEvent.pointerDown(el, { clientX: 100 });
    fireEvent.pointerUp(el, { clientX: 400 });
    expect(viewed()).toBe(first);
    fireEvent.pointerDown(el, { clientX: 100 });
    fireEvent.pointerUp(el, { clientX: 400 });
    expect(viewed()).toBe(first);
  });
  it('человека можно отметить, в том числе нового', () => {
    const app = openDacha();
    const id = viewed();
    click('Отметить человека');
    fireEvent.change(screen.getByLabelText('Новое имя'), { target: { value: 'Барсик' } });
    click('Добавить');
    const person = app.get().frame.people.find(p => p.name === 'Барсик')!;
    expect(app.get().frame.media.find(m => m.id === id)!.personIds).toContain(person.id);
  });
});

describe('поздравления', () => {
  const send = (showOn: string | null) => {
    const app = open();
    const media = demoVideo(NOW, 'newyear');
    act(() => app.dispatch({ type: 'sendGreeting', media, greeting: { id: 'g', mediaId: media.id, from: 'Ани', showOn, status: 'new' } }));
    return app;
  };
  it('появляется открытка, видео само не запускается', () => {
    const app = send(null);
    expect(screen.getByRole('heading', { name: 'Вам поздравление от Ани' })).toBeInTheDocument();
    expect(screen.queryByTestId('video')).toBeNull();
    click('Смотреть');
    expect(screen.getByTestId('video')).toBeInTheDocument();
    expect(app.get().frame.greetings[0].status).toBe('seen');
  });
  it('«Позже» убирает открытку, видео ждёт с отметкой «новое»', () => {
    send(null);
    click('Позже');
    expect(screen.queryByText(/Вам поздравление/)).toBeNull();
    click('Альбомы');
    tab('Видео');
    expect(within(screen.getByTestId('tile')).getByText('новое')).toBeInTheDocument();
  });
  it('до назначенного дня ничего не видно', () => {
    send('2099-12-31');
    expect(screen.queryByText(/Вам поздравление/)).toBeNull();
    click('Альбомы');
    tab('Видео');
    expect(screen.queryByTestId('tile')).toBeNull();
  });
  it('пока видео идёт, рамка не возвращается к показу', () => {
    vi.useFakeTimers();
    send(null);
    click('Смотреть');
    act(() => { vi.advanceTimersByTime(15_000); });
    expect(screen.getByTestId('video')).toHaveClass('playing');
    act(() => { vi.advanceTimersByTime(200_000); });
    expect(screen.queryByTestId('video')).toBeNull();
    vi.useRealTimers();
  });
});

import { act, fireEvent, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { demoPhotos, demoVideo } from '../demo/photos';
import type { Media } from '../domain/types';
import { renderApp } from '../test/render';
import { FrameApp } from './FrameApp';
import { Library } from './Library';

const NOW = '2026-12-27T12:00:00';
const click = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
const open = () => {
  const app = renderApp(<FrameApp />);
  act(() => app.dispatch({ type: 'addMedia', media: demoPhotos(NOW) }));
  fireEvent.click(screen.getByTestId('show'));
  return app;
};
const library = () => { const app = open(); click('Фотографии'); return app; };
const collections = () => { const app = library(); tab('Подборки'); return app; };
const tab = (name: string) => fireEvent.click(screen.getByRole('tab', { name }));
const viewed = () => screen.getByTestId('viewer').getAttribute('data-id');

describe('альбомы', () => {
  it('люди без имени подписаны «Кто это?», названные – по имени', () => {
    const app = collections();
    expect(screen.getAllByRole('button', { name: /Кто это\?/ })).toHaveLength(4);
    act(() => app.dispatch({ type: 'namePerson', id: 'misha', name: 'Миша' }));
    expect(screen.getByRole('button', { name: /Миша/ })).toBeInTheDocument();
  });
  it('человека подписывают прямо здесь, внутри его фото', () => {
    const app = collections();
    fireEvent.click(screen.getAllByRole('button', { name: /Кто это\?/ })[0]);
    fireEvent.change(screen.getByLabelText('Имя'), { target: { value: 'Миша' } });
    expect(screen.getByRole('heading', { name: 'Миша' })).toBeInTheDocument();
    expect(app.get().frame.people.filter(p => p.name === 'Миша')).toHaveLength(1);
  });
  it('папки видны как альбомы, показ альбома проходит один круг и возвращается к свежим', () => {
    vi.useFakeTimers();
    collections();
    fireEvent.click(screen.getAllByRole('button', { name: /^Дача/ })[0]);
    click('Включить показ');
    expect(screen.getByText('Дача', { selector: '.caption-title' })).toBeInTheDocument();
    for (let i = 0; i < 6; i++) act(() => { vi.advanceTimersByTime(10_000); });
    expect(screen.queryByText('Дача', { selector: '.caption-title' })).toBeNull();
    vi.useRealTimers();
  });
});

describe('как в Google Фото', () => {
  const at = (id: string, takenAt: string | null, place?: string): Media => ({ ...demoPhotos(NOW)[0], id, hash: id, takenAt, place, country: undefined, folder: undefined, personIds: [] });
  const withPhotos = (...media: Media[]) => {
    const app = renderApp(<FrameApp />);
    act(() => app.dispatch({ type: 'addMedia', media }));
    fireEvent.click(screen.getByTestId('show'));
    click('Фотографии');
    return app;
  };
  const days = () => screen.getAllByRole('heading', { level: 2 }).map(h => h.textContent);
  const three = () => withPhotos(at('a', '2024-07-03T10:00:00', 'Кемер'), at('b', '2024-07-03T12:00:00', 'Кемер'), at('c', '2023-01-05T10:00:00'), at('d', null));
  const pick = (i: number) => fireEvent.click(screen.getAllByTestId('tile')[i]);

  it('в показе одна кнопка «Фотографии», остальное внутри: фото, подборки, добавить, найти', () => {
    open();
    for (const name of ['Альбомы', 'Добавить', 'Найти']) expect(screen.queryByRole('button', { name })).toBeNull();
    click('Фотографии');
    expect(screen.getAllByRole('tab').map(x => x.textContent)).toEqual(['Фото', 'Подборки']);
    click('Найти');
    expect(screen.getByRole('heading', { name: 'Найти фото' })).toBeInTheDocument();
    click('Назад');
    click('Добавить');
    expect(screen.getByRole('heading', { name: 'Добавьте фото' })).toBeInTheDocument();
    click('Назад');
    expect(screen.getByRole('tab', { name: 'Фото' })).toBeInTheDocument();
  });
  it('из поиска возвращаемся на ту же вкладку', () => {
    collections();
    click('Найти');
    click('Назад');
    expect(screen.getByRole('tab', { name: 'Подборки' })).toHaveAttribute('aria-selected', 'true');
  });
  it('фото идут по дням, новые сверху, без даты – в конце', () => {
    three();
    expect(days()).toEqual(['3 июля 2024Кемер', '5 января 2023', 'Без даты']);
    expect(screen.getAllByTestId('tile')).toHaveLength(4);
  });
  it('можно выбрать сразу весь день', () => {
    three();
    click('Выбрать');
    click('Выбрать день: 3 июля 2024');
    expect(screen.getByRole('heading', { name: 'Выбрано: 2' })).toBeInTheDocument();
    click('Выбрать день: 3 июля 2024');
    expect(screen.getByRole('heading', { name: 'Выберите фото' })).toBeInTheDocument();
  });
  it('долгое нажатие на фото начинает выбор', () => {
    three();
    fireEvent.contextMenu(screen.getAllByTestId('tile')[1]);
    expect(screen.getByRole('heading', { name: 'Выбрано: 1' })).toBeInTheDocument();
  });
  it('альбом: создать из выбранного, дополнить, переименовать, убрать фото, удалить вместе с фото нельзя', () => {
    const app = three();
    const albums = () => app.get().frame.albums.map(a => [a.name, [...a.mediaIds].sort().join('')]);
    click('Выбрать'); pick(0); pick(1);
    click('В альбом');
    fireEvent.change(screen.getByLabelText('Название альбома'), { target: { value: 'Море' } });
    click('Создать');
    expect(albums()).toEqual([['Море', 'ab']]);
    click('Выбрать'); pick(1); pick(2);
    click('В альбом');
    click(/^Море/);
    expect(albums()).toEqual([['Море', 'abc']]);
    tab('Подборки');
    click(/^Море/);
    click('Изменить альбом');
    fireEvent.change(screen.getByLabelText('Название альбома'), { target: { value: 'Отпуск' } });
    click('Сохранить');
    expect(screen.getByRole('heading', { name: 'Отпуск' })).toBeInTheDocument();
    click('Выбрать'); pick(0);
    click('Убрать из альбома');
    expect(albums()[0][1]).toHaveLength(2);
    click('Изменить альбом');
    click('Удалить альбом');
    expect(albums()).toEqual([]);
    expect(app.get().frame.media).toHaveLength(4);
    expect(screen.getByRole('tab', { name: 'Подборки' })).toBeInTheDocument();
  });
  it('в подборках есть места, а раздел открывается целиком', () => {
    three();
    tab('Подборки');
    expect(screen.getByRole('button', { name: /^Недавно добавленные/ })).toBeInTheDocument();
    click('Места');
    click(/^Кемер/);
    expect(screen.getAllByTestId('tile')).toHaveLength(2);
    click('Назад');
    expect(screen.getByRole('heading', { name: 'Места' })).toBeInTheDocument();
    click('Назад');
    expect(screen.getByRole('tab', { name: 'Подборки' })).toHaveAttribute('aria-selected', 'true');
  });
});

describe('просмотр', () => {
  const openDacha = () => { const app = collections(); fireEvent.click(screen.getAllByRole('button', { name: /^Дача/ })[0]); fireEvent.click(screen.getAllByTestId('tile')[0]); return app; };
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
    click('Фотографии');
    tab('Подборки');
    click(/^Видео/);
    expect(within(screen.getByTestId('tile')).getByText('новое')).toBeInTheDocument();
  });
  it('до назначенного дня ничего не видно', () => {
    send('2099-12-31');
    expect(screen.queryByText(/Вам поздравление/)).toBeNull();
    click('Фотографии');
    tab('Подборки');
    expect(screen.queryByRole('button', { name: /^Видео/ })).toBeNull();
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

it('альбом, собранный руками, показывает свою обложку и порядок', () => {
  const app = renderApp(<Library tab="collections" onClose={() => {}} onWatch={() => {}} onPlaying={() => {}} />);
  const [a, b, c] = demoPhotos('2026-05-10T12:00:00').slice(0, 3);
  act(() => { app.dispatch({ type: 'reset' }); app.dispatch({ type: 'addMedia', media: [a, b, c].map(m => ({ ...m, folder: undefined })) }); });
  act(() => { app.dispatch({ type: 'saveAlbum', album: { id: 'x', name: 'Мой', mediaIds: [c.id, a.id, b.id], origin: 'hand', ordered: true, cover: b.id } }); });
  fireEvent.click(screen.getByRole('button', { name: /^Мой/ }));
  const labels = () => screen.getAllByTestId('tile').map(x => x.getAttribute('data-id'));
  expect(labels()).toEqual([c.id, a.id, b.id]);
});

import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { readPlaces } from './places';

const where = readPlaces(readFileSync('public/places.txt', 'utf8'));

it.each([
  ['Красная площадь', 55.754, 37.62, 'Москва', 'Россия'], ['окраина Москвы', 55.83, 37.63, 'Москва', 'Россия'], ['Петергоф', 59.88, 29.9, 'Петергоф', 'Россия'],
  ['Суздаль', 56.42, 40.45, 'Суздаль', 'Россия'], ['Красная Поляна, а не Сочи', 43.68, 40.2, 'Красная Поляна', 'Россия'],
  ['Кемер', 36.6, 30.56, 'Кемер', 'Турция'], ['Дубай', 25.197, 55.274, 'Дубай', 'Объединенные Арабские Эмираты'], ['Флоренция', 43.77, 11.256, 'Флоренция', 'Италия'],
])('%s', (_, lat, lon, place, country) => expect(where(lat, lon)).toEqual({ place, country: expect.stringMatching(new RegExp(`^${country.slice(0, 5)}|^ОАЭ`)) }));

it('посреди океана места нет', () => expect(where(-40, -130)).toBeNull());
it('через линию перемены дат ближайшее место тоже находится', () => expect(readPlaces('Рядом\tFJ\t-16.80\t179.95\t5')(-16.8, -179.95)).toMatchObject({ place: 'Рядом' }));

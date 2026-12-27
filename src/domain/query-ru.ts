import type { Album, Id, Person } from './types';
import { day } from './dates';

export interface QueryContext { people: Person[]; places: string[]; topics: string[]; albums: Album[]; now: string }

export interface Filter {
  personIds: Id[];
  /** Конкретный интервал, YYYY-MM-DD включительно. */
  from?: string;
  to?: string;
  /** Каждый год, MM-DD включительно; from > to означает переход через Новый год. */
  yearly?: { from: string; to: string };
  places: string[];
  topics: string[];
  albumIds: Id[];
}

const fold = (s: string) => s.toLowerCase().replace(/ё/g, 'е');
const words = (s: string) => fold(s).match(/[а-яa-z0-9]+/g) ?? [];

// Окончания, с которыми основа имени или названия встречается в речи: Миш-а, Миш-ей, Миш-ины.
const ENDINGS = new Set(('|а|я|ы|и|у|ю|е|о|ь|й|ой|ей|ьей|ью|ом|ем|ам|ям|ах|ях|ов|ев|ами|ями|ому|ему|ого|его|ую|ый|ий|ая|яя|ое|ее|ые|ие|ым|им|ых|их'
  + '|ин|ина|ины|ино|ину|иной|иных|иным').split('|'));

const stem = (word: string) => word.replace(/(ый|ий|ой|ая|яя|ое|ее|[аеиоуыюяьй])$/, '');

const IRREGULAR: Record<string, string> = { лев: 'льв', мать: 'матер', дочь: 'дочер' };

/** Основы слова, включая беглую гласную: Юрий – юри, Павел – павл, отец – отц, Игорек – игорьк. */
function bases(word: string): string[] {
  if (IRREGULAR[word]) return [IRREGULAR[word]];
  const found = [stem(word)];
  if (/ий$/.test(word)) found.push(word.slice(0, -1));
  const fleeting = /^(.+[^аеиоуыэюя])[ео]([лцк])$/.exec(word);
  if (fleeting) found.push(fleeting[1] + fleeting[2], `${fleeting[1]}ь${fleeting[2]}`);
  return found.filter(b => b.length >= 2);
}

function wordMatches(target: string, spoken: string): boolean {
  if (spoken === target) return true;
  // Дочка – дочек, Санька – санек.
  const many = /^(.+[^аеиоуыэюяь])ь?ка$/.exec(target);
  if (many && (spoken === `${many[1]}ек` || spoken === `${many[1]}ок`)) return true;
  return bases(target).some(b => spoken.startsWith(b) && ENDINGS.has(spoken.slice(b.length)));
}

const saysAll = (title: string, spoken: string[]) => {
  const parts = words(title);
  return parts.length > 0 && parts.every(t => spoken.some(w => wordMatches(t, w)));
};
const saysAny = (name: string, spoken: string[]) => words(name).some(t => spoken.some(w => wordMatches(t, w)));

/** Темы, которые называют не так, как они записаны. */
const TOPIC_HINTS: Record<string, RegExp> = { свадьба: /^свад[ье]б/, 'день рождения': /^(рожден|именин)/ };

const SEASONS: [RegExp, string, string][] = [
  [/^зим(а|ы|е|у|ой)$/, '12-01', '02-28'],
  [/^весн(а|ы|е|у|ой)$/, '03-01', '05-31'],
  [/^лет(о|а|у|ом|е)$/, '06-01', '08-31'],
  [/^осен(ь|и|ью)$/, '09-01', '11-30'],
];
const MONTHS: [RegExp, number][] = [
  [/^январ/, 31], [/^феврал/, 28], [/^март(а|е|у|ом)?$/, 31], [/^апрел/, 30], [/^ма(й|я|е|ю|ем)$/, 31], [/^июн/, 30],
  [/^июл/, 31], [/^август/, 31], [/^сентябр/, 30], [/^октябр/, 31], [/^ноябр/, 30], [/^декабр/, 31],
];

type Period = Pick<Filter, 'from' | 'to' | 'yearly'>;

function inYear(from: string, to: string, endYear: number): Period {
  return { from: `${from > to ? endYear - 1 : endYear}-${from}`, to: `${endYear}-${to}` };
}

function parsePeriod(spoken: string[], now: string): Period {
  const today = day(now);
  const thisYear = Number(today.slice(0, 4));
  const yearWord = spoken.find(w => /^(19|20)\d\d$/.test(w));
  const past = spoken.some(w => /^прошл/.test(w));
  const current = spoken.some(w => /^эт(о|им|ом|ой|от)$/.test(w));

  let part: [string, string] | undefined;
  if (/(^| )нов[а-я]{2,3} год/.test(spoken.join(' '))) part = ['12-30', '01-08'];
  part ??= SEASONS.flatMap(([re, from, to]): [string, string][] => (spoken.some(w => re.test(w)) ? [[from, to]] : []))[0];
  part ??= MONTHS.flatMap(([re, last], i): [string, string][] => {
    const mm = String(i + 1).padStart(2, '0');
    return spoken.some(w => re.test(w)) ? [[`${mm}-01`, `${mm}-${last}`]] : [];
  })[0];

  if (part) {
    if (yearWord) return inYear(...part, Number(yearWord));
    if (current) return inYear(...part, part[0] > part[1] && today.slice(5) >= part[0] ? thisYear + 1 : thisYear);
    if (past) return inYear(...part, `${thisYear}-${part[1]}` < today ? thisYear : thisYear - 1);
    return { yearly: { from: part[0], to: part[1] } };
  }
  if (yearWord) return inYear('01-01', '12-31', Number(yearWord));
  if (spoken.some(w => /^год/.test(w))) {
    if (past) return inYear('01-01', '12-31', thisYear - 1);
    if (current) return inYear('01-01', '12-31', thisYear);
  }
  return {};
}

/** Разбирает фразу без нейронки. null – ничего знакомого не услышали. */
export function parseQuery(text: string, ctx: QueryContext): Filter | null {
  const spoken = words(text);
  const filter: Filter = {
    personIds: ctx.people.filter(p => p.name && saysAny(p.name, spoken)).map(p => p.id),
    ...parsePeriod(spoken, ctx.now),
    places: ctx.places.filter(p => saysAll(p, spoken)),
    topics: ctx.topics.filter(t => (TOPIC_HINTS[t] ? spoken.some(w => TOPIC_HINTS[t].test(w)) : saysAll(t, spoken))),
    albumIds: ctx.albums.filter(a => saysAll(a.name, spoken)).map(a => a.id),
  };
  // Альбом, названный самим запросом, – снимок на тот день. Ищем заново, чтобы попали новые фото.
  const snapshots = ctx.albums.filter(a => a.asked === a.name && filter.albumIds.includes(a.id)).map(a => a.id);
  const others = filter.albumIds.filter(id => !snapshots.includes(id));
  if (filter.personIds.length || filter.from || filter.yearly || filter.places.length || filter.topics.length || others.length) filter.albumIds = others;
  const empty = !filter.personIds.length && !filter.from && !filter.yearly
    && !filter.places.length && !filter.topics.length && !filter.albumIds.length;
  return empty ? null : filter;
}

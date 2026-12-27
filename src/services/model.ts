import { addDays, day } from '../domain/dates';
import { parseQuery, type Filter, type QueryContext } from '../domain/query-ru';
import type { LocalLlm, Media } from '../domain/types';
import type { Llm } from './types';

export const LLM_TIMEOUT_MS = 30_000;
const DELAY_MS = { fast: 2_000, slow: 12_000 };

/** Косвенные фразы, которые простой поиск не понимает. */
const HINTS: [RegExp, string][] = [
  [/купа|плава|пляж|загора|отдыхали/i, 'море'], [/огород|шашлык|грядк|за город/i, 'дача'], [/женил|замуж|невест|жених|поженил/i, 'свадьба'],
  [/елк|ёлк|дед мороз|подар/i, 'Новый год'], [/торт|свечи|праздновал/i, 'день рождения'], [/учи|урок|первый раз в первый/i, 'школа'],
];
const CHILDHOOD = /маленьк|малыш|младен|в детстве/i;
const TWO_YEARS = 730;

/** Имитация ответа модели: заготовленный разбор поверх простого поиска. */
export function understand(text: string, ctx: QueryContext, media: Media[]): Filter | null {
  const base = parseQuery(text, ctx);
  const topics = HINTS.filter(([re, topic]) => re.test(text) && ctx.topics.includes(topic)).map(([, topic]) => topic);
  if (!base && !topics.length) return null;
  const filter: Filter = { ...(base ?? { personIds: [], places: [], topics: [], albumIds: [] }) };
  filter.topics = [...new Set([...filter.topics, ...topics])];

  if (CHILDHOOD.test(text) && filter.personIds.length) {
    const days = media.filter(m => m.takenAt && m.personIds.some(p => filter.personIds.includes(p))).map(m => day(m.takenAt!)).sort();
    if (days.length) { filter.from = days[0]; filter.to = addDays(days[0], TWO_YEARS); }
  }
  return filter;
}

export function demoLlm(llm: LocalLlm): Llm | null {
  if (llm === 'none') return null;
  return {
    toFilter: (text, ctx, media, signal) => new Promise((resolve, reject) => {
      const timer = setTimeout(() => resolve(understand(text, ctx, media)), DELAY_MS[llm]);
      signal.addEventListener('abort', () => { clearTimeout(timer); reject(signal.reason as Error); });
    }),
  };
}

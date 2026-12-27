import { addDays, day } from '../domain/dates';
import { parseQuery, type Filter, type QueryContext } from '../domain/query-ru';
import type { LlmId, Media } from '../domain/types';
import type { Llm } from './types';

export const LLM_TIMEOUT_MS = 30_000;
/** Названия – как у вендоров. Gemma запускают на своём сервере, обычно она отвечает дольше. */
export const MODELS: Record<Exclude<LlmId, 'none'>, { name: string; vendor: string; delay: number }> = {
  'gpt-6-luna': { name: 'GPT-6 Luna', vendor: 'OpenAI', delay: 2_000 },
  'gemini-3.5-flash-lite': { name: 'Gemini 3.5 Flash-Lite', vendor: 'Google', delay: 2_000 },
  'claude-haiku-5-5': { name: 'Claude Haiku 5.5', vendor: 'Anthropic', delay: 2_000 },
  'gemma4:e4b': { name: 'Gemma 4 E4B', vendor: 'Google', delay: 12_000 },
};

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

/** Модель живёт на сервере: без интернета её нет. */
export function demoLlm(llm: LlmId, online: boolean): Llm | null {
  if (llm === 'none' || !online) return null;
  return {
    toFilter: (text, ctx, media, signal) => new Promise((resolve, reject) => {
      const timer = setTimeout(() => resolve(understand(text, ctx, media)), MODELS[llm].delay);
      signal.addEventListener('abort', () => { clearTimeout(timer); reject(signal.reason as Error); });
    }),
  };
}

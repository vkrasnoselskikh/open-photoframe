import type { Filter, QueryContext } from '../domain/query-ru';
import type { Media } from '../domain/types';

/** Распознавание речи на планшете. */
export interface Speech { listen(signal: AbortSignal): Promise<string> }

/** Модель на планшете: превращает фразу в фильтр, сами фото не выбирает. */
export interface Llm { toFilter(text: string, ctx: QueryContext, media: Media[], signal: AbortSignal): Promise<Filter | null> }

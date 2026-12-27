import type { Id } from '../domain/types';
import { deleteBlob } from './blobs';
import type { Store } from './store';

/** Удаляет фото с рамки. Файл стираем последним: при обрыве в списке не останется фото без файла. */
export async function deleteMedia(store: Store, ids: Id[]): Promise<void> {
  const keys = store.get().frame.media.flatMap(m => (ids.includes(m.id) && m.src.type === 'blob' ? [m.src.key] : []));
  store.dispatch({ type: 'deleteMedia', ids });
  try {
    await store.saved();
    for (const key of keys) await deleteBlob(key);
  } catch (e) { console.error(e); }
}

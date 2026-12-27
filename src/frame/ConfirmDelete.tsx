import type { Media } from '../domain/types';
import { deleteMedia } from '../store/deleteMedia';
import { useStore } from '../store/store';
import { t } from '../text/ru';
import { Icon } from './icons';

/** onDelete вызывается до удаления: экран успевает перейти к соседнему фото. */
export function ConfirmDelete({ media, onDelete, onClose }: { media: Media[]; onDelete?: () => void; onClose: () => void }) {
  const store = useStore();
  const photos = media.filter(m => m.kind === 'photo').length;
  const title = t.remove.title(photos, media.length - photos);
  return (
    <div className="overlay" role="alertdialog" aria-modal="true" aria-label={title}>
      <div className="card">
        <Icon name="trash" />
        <h2>{title}</h2>
        <p>{t.remove.hint}</p>
        <div className="row">
          <button autoFocus onClick={onClose}>{t.common.cancel}</button>
          <button className="danger" onClick={() => { onDelete?.(); void deleteMedia(store, media.map(m => m.id)); onClose(); }}>{t.remove.yes}</button>
        </div>
      </div>
    </div>
  );
}

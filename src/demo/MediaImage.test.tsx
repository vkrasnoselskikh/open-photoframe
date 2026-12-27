import { render, waitFor } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { putBlob } from '../store/blobs';
import { MediaImage } from './MediaImage';

it('свои фото браузер не перетаскивает мышью: иначе не работает свайп', async () => {
  URL.createObjectURL ??= () => 'blob:x';
  URL.revokeObjectURL ??= () => {};
  vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:x');
  await putBlob('own', new Blob(['x']));
  const { container } = render(<MediaImage fit="contain" media={{ id: 'o', kind: 'photo', src: { type: 'blob', key: 'own' }, takenAt: null, addedAt: '', topics: [], personIds: [], source: 'usb', hash: 'own', bytes: 1 }} />);
  await waitFor(() => expect(container.querySelectorAll('img')).toHaveLength(2));
  container.querySelectorAll('img').forEach(i => expect(i).toHaveAttribute('draggable', 'false'));
});

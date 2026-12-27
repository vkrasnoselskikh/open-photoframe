import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it } from 'vitest';
import { renderApp } from '../test/render';
import { SendPage } from './SendPage';

it('страница на телефоне отправляет фото на рамку', async () => {
  const app = renderApp(<SendPage decode={async () => true} />);
  expect(screen.getByText(/Фоторамка/)).toBeInTheDocument();
  await userEvent.upload(screen.getByLabelText('Выбрать фото'), new File(['1'], '1.jpg', { type: 'image/jpeg' }));
  expect(await screen.findByText('Отправлено: 1 фото')).toBeInTheDocument();
  expect(app.get().frame.media[0]).toMatchObject({ source: 'phone' });
});

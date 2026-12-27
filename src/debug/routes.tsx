import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { FrameApp } from '../frame/FrameApp';
import { PortalApp } from '../portal/PortalApp';
import { SendPage } from '../send/SendPage';
import { useBucket } from '../store/blobs';
import { createStore, StoreContext } from '../store/store';
import { Workbench } from './Workbench';

// Свой бакет: сброс прототипа не должен задеть фото настоящей рамки.
useBucket('photos-debug');
const store = createStore('photoframe');

/** Прототип с имитациями облака, кабинета, голоса и модели. */
export const debugApp = (
  <StoreContext value={store}>
    <BrowserRouter basename={`${import.meta.env.BASE_URL}debug`}>
      <Routes>
        <Route path="/frame" element={<FrameApp />} />
        <Route path="/portal" element={<PortalApp />} />
        <Route path="/send" element={<SendPage />} />
        <Route path="*" element={<Workbench />} />
      </Routes>
    </BrowserRouter>
  </StoreContext>
);

import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Route, Routes } from 'react-router-dom';
import './base.css';
import { Workbench } from './debug/Workbench';
import { FrameApp } from './frame/FrameApp';
import { PortalApp } from './portal/PortalApp';
import { SendPage } from './send/SendPage';
import { createStore, StoreContext } from './store/store';

const store = createStore('photoframe');

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <StoreContext value={store}>
      <BrowserRouter>
        <Routes>
          <Route path="/frame" element={<FrameApp />} />
          <Route path="/portal" element={<PortalApp />} />
          <Route path="/send" element={<SendPage />} />
          <Route path="*" element={<Workbench />} />
        </Routes>
      </BrowserRouter>
    </StoreContext>
  </StrictMode>,
);

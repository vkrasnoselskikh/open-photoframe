import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './base.css';
import './kiosk/install';
import { FrameApp } from './frame/FrameApp';
import { keepForever } from './store/blobs';
import { createLink, LinkContext } from './kiosk/link';
import { openKiosk } from './store/kiosk';
import { StoreContext } from './store/store';

/** Без VITE_SERVER рамка собирается без облака; «/» – сервер на том же адресе. */
const SERVER = import.meta.env.VITE_SERVER ? new URL(import.meta.env.VITE_SERVER as string, location.href).href.replace(/\/$/, '') : undefined;
const RETRY_MS = 30_000;
/** За рамкой никто не следит: после сбоя она должна подняться сама. */
const retry = (e: unknown) => { console.error(e); setTimeout(() => location.reload(), RETRY_MS); };

async function start() {
  const page = location.pathname.slice(import.meta.env.BASE_URL.length).split('/')[0];
  if (page === 'debug') return (await import('./debug/routes')).debugApp;
  if (SERVER !== undefined && page === 'cabinet') { const { CabinetApp } = await import('./cabinet/CabinetApp'); return <CabinetApp />; }
  const store = await openKiosk();
  void keepForever();
  const link = SERVER === undefined ? null : createLink({ server: SERVER, store });
  link?.start();
  return <StoreContext value={store}><LinkContext value={link}><FrameApp /></LinkContext></StoreContext>;
}

const root = createRoot(document.getElementById('root')!, { onUncaughtError: retry });
start().then(app => root.render(<StrictMode>{app}</StrictMode>), retry);

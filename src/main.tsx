import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './base.css';
import './kiosk/install';
import { FrameApp } from './frame/FrameApp';
import { keepForever } from './store/blobs';
import { openKiosk } from './store/kiosk';
import { StoreContext } from './store/store';

const RETRY_MS = 30_000;
/** За рамкой никто не следит: после сбоя она должна подняться сама. */
const retry = (e: unknown) => { console.error(e); setTimeout(() => location.reload(), RETRY_MS); };

async function start() {
  if (/^debug(\/|$)/.test(location.pathname.slice(import.meta.env.BASE_URL.length))) return (await import('./debug/routes')).debugApp;
  const store = await openKiosk();
  void keepForever();
  return <StoreContext value={store}><FrameApp /></StoreContext>;
}

const root = createRoot(document.getElementById('root')!, { onUncaughtError: retry });
start().then(app => root.render(<StrictMode>{app}</StrictMode>), retry);

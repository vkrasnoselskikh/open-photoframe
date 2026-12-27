import { useEffect, useState } from 'react';
import { useIdle } from '../frame/useIdle';
import { useKiosk } from '../store/store';

const CHECK_MS = 60 * 60_000;
const QUIET_MS = 60_000;

/** Ставит новую версию, только когда рамка минуту просто показывает фото. */
export function useUpdates(quiet: boolean): void {
  const kiosk = useKiosk();
  const [next, setNext] = useState<ServiceWorker | null>(null);

  useEffect(() => {
    if (!kiosk || !import.meta.env.PROD || !('serviceWorker' in navigator)) return;
    let gone = false;
    let timer: ReturnType<typeof setInterval>;
    let check = () => {};
    // При самой первой установке перезагружать нечего.
    let running = navigator.serviceWorker.controller !== null;
    const changed = () => { if (running) location.reload(); running = true; };
    navigator.serviceWorker.addEventListener('controllerchange', changed);
    navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`, { updateViaCache: 'none' }).then(r => {
      if (gone) return;
      const look = () => { if (r.waiting && r.active) setNext(r.waiting); };
      look();
      r.addEventListener('updatefound', () => r.installing?.addEventListener('statechange', look));
      check = () => { r.update().catch(() => { /* нет сети: проверим позже */ }); };
      timer = setInterval(check, CHECK_MS);
      window.addEventListener('online', check);
    }, e => console.error(e));
    return () => { gone = true; clearInterval(timer); window.removeEventListener('online', check); navigator.serviceWorker.removeEventListener('controllerchange', changed); };
  }, [kiosk]);

  useIdle(QUIET_MS, quiet && next !== null, () => next?.postMessage('activate'));
}

import { useSyncExternalStore } from 'react';

interface InstallEvent extends Event { prompt(): Promise<unknown> }
let offer: InstallEvent | null = null;
const listeners = new Set<() => void>();
const set = (e: InstallEvent | null) => { offer = e; listeners.forEach(f => f()); };

// Браузер предлагает установку один раз, обычно раньше, чем открыли настройки.
window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); set(e as InstallEvent); });
window.addEventListener('appinstalled', () => set(null));

/** Кнопка установки, если браузер её разрешает. */
export function useInstall(): (() => void) | null {
  const e = useSyncExternalStore(f => { listeners.add(f); return () => listeners.delete(f); }, () => offer);
  return e && (() => { void e.prompt(); set(null); });
}

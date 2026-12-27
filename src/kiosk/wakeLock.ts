import { useEffect } from 'react';
import { useKiosk } from '../store/store';

/** Не даёт экрану погаснуть. Браузер снимает запрет, когда рамку сворачивают, – просим снова. */
export function useWakeLock(): void {
  const kiosk = useKiosk();
  useEffect(() => {
    if (!kiosk || !('wakeLock' in navigator)) return;
    let lock: WakeLockSentinel | null = null;
    let gone = false;
    const ask = async () => {
      if (gone || document.visibilityState !== 'visible' || (lock && !lock.released)) return;
      try { lock = await navigator.wakeLock.request('screen'); if (gone) void lock.release(); } catch { /* разряжен или запрещено: спросим при следующем касании */ }
    };
    void ask();
    document.addEventListener('visibilitychange', ask);
    window.addEventListener('pointerdown', ask);
    return () => { gone = true; void lock?.release(); document.removeEventListener('visibilitychange', ask); window.removeEventListener('pointerdown', ask); };
  }, [kiosk]);
}

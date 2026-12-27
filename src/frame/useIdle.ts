import { useEffect, useRef } from 'react';

const EVENTS = ['pointerdown', 'pointermove', 'keydown', 'wheel'] as const;

export function useIdle(ms: number, active: boolean, onIdle: () => unknown) {
  const callback = useRef(onIdle);
  callback.current = onIdle;
  useEffect(() => {
    if (!active) return;
    let timer: ReturnType<typeof setTimeout>;
    const restart = () => {
      clearTimeout(timer);
      timer = setTimeout(() => callback.current(), ms);
    };
    restart();
    EVENTS.forEach(e => window.addEventListener(e, restart));
    return () => { clearTimeout(timer); EVENTS.forEach(e => window.removeEventListener(e, restart)); };
  }, [ms, active]);
}

import { useRef, type PointerEvent } from 'react';

const THRESHOLD = 50;

/** Листание пальцем: влево – вперёд (+1), вправо – назад (-1). */
export function useSwipe(onSwipe: (by: 1 | -1) => void) {
  const start = useRef<number | null>(null);
  const swiped = useRef(false);
  return {
    /** Было ли последнее касание листанием: тогда click после него не считается нажатием. */
    moved: () => swiped.current,
    handlers: {
      onPointerDown: (e: PointerEvent) => { start.current = e.clientX; swiped.current = false; },
      onPointerUp: (e: PointerEvent) => {
        if (start.current === null) return;
        const dx = e.clientX - start.current;
        start.current = null;
        if (Math.abs(dx) < THRESHOLD) return;
        swiped.current = true;
        onSwipe(dx < 0 ? 1 : -1);
      },
      onPointerCancel: () => { start.current = null; },
    },
  };
}

import { useRef, useState, type PointerEvent } from 'react';

const SWIPE = 50;
/** Меньший сдвиг – дрожание пальца, а не движение. */
const STILL = 10;
const MAX = 5;
const DOUBLE_SCALE = 2.5;
const DOUBLE_MS = 300;
const DOUBLE_NEAR = 40;

interface Point { x: number; y: number }
interface View extends Point { scale: number }
const WHOLE: View = { scale: 1, x: 0, y: 0 };
const between = (a: number, min: number, max: number) => Math.min(max, Math.max(min, a));

/**
 * Жесты на фото: листание, приближение двумя пальцами или двойным касанием, сдвиг приближённого.
 * id – какое фото на экране: у нового масштаб сбрасывается.
 */
export function useGestures(id: string, onSwipe: (by: 1 | -1) => void, zoomable = true) {
  const [state, setState] = useState({ id, view: WHOLE });
  const view = state.id === id ? state.view : WHOLE;
  const latest = useRef(view);
  latest.current = view;
  const fingers = useRef(new Map<number, Point>());
  const start = useRef<Point | null>(null);
  const moved = useRef(false);
  const lastTap = useRef<Point & { at: number } | null>(null);

  const set = (next: View) => { latest.current = next; setState({ id, view: next }); };
  /** Точка from фотографии оказывается под точкой to. */
  const zoom = (box: DOMRect, scale: number, from: Point, to: Point) => {
    const old = latest.current;
    const s = between(scale, 1, MAX);
    const along = (size: number, a: number, b: number, shift: number) => between(b - ((a - shift) / old.scale) * s, size * (1 - s), 0) + 0;
    set({ scale: s, x: along(box.width, from.x, to.x, old.x), y: along(box.height, from.y, to.y, old.y) });
  };
  const place = (e: PointerEvent, box: DOMRect): Point => ({ x: e.clientX - box.left, y: e.clientY - box.top });
  const pair = () => { const [a, b] = [...fingers.current.values()]; return { mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, gap: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)) }; };
  const lift = (e: PointerEvent) => { fingers.current.delete(e.pointerId); };

  return {
    view, zoomed: view.scale > 1,
    reset: () => set(WHOLE),
    style: { transform: `translate(${view.x}px, ${view.y}px) scale(${view.scale})` },
    /** Был ли последний жест движением: тогда click после него не считается нажатием. */
    moved: () => moved.current,
    handlers: {
      onPointerDown: (e: PointerEvent) => {
        if ((e.target as Element).closest('button, .overlay')) return;
        const p = place(e, e.currentTarget.getBoundingClientRect());
        if (fingers.current.size >= 2) return;
        fingers.current.set(e.pointerId, p);
        if (fingers.current.size === 1) { start.current = p; moved.current = false; } else { start.current = null; moved.current = true; }
      },
      onPointerMove: (e: PointerEvent) => {
        const old = fingers.current.get(e.pointerId);
        if (!old || !zoomable) return;
        const box = e.currentTarget.getBoundingClientRect();
        const p = place(e, box);
        if (fingers.current.size === 2) {
          const before = pair();
          fingers.current.set(e.pointerId, p);
          const after = pair();
          zoom(box, latest.current.scale * (after.gap / before.gap), before.mid, after.mid);
        } else if (latest.current.scale > 1) {
          if (!moved.current && start.current && Math.hypot(p.x - start.current.x, p.y - start.current.y) < STILL) return;
          moved.current = true;
          fingers.current.set(e.pointerId, p);
          zoom(box, latest.current.scale, old, p);
        }
      },
      onPointerUp: (e: PointerEvent) => {
        if (!fingers.current.has(e.pointerId)) return;
        lift(e);
        const from = start.current;
        start.current = null;
        if (!from) return;
        const box = e.currentTarget.getBoundingClientRect();
        const p = place(e, box);
        const dx = p.x - from.x;
        if (latest.current.scale === 1 && Math.abs(dx) >= SWIPE) { moved.current = true; lastTap.current = null; return onSwipe(dx < 0 ? 1 : -1); }
        if (moved.current || !zoomable || Math.hypot(dx, p.y - from.y) >= STILL) return;
        const last = lastTap.current;
        const twice = last && e.timeStamp - last.at < DOUBLE_MS && Math.hypot(p.x - last.x, p.y - last.y) < DOUBLE_NEAR;
        lastTap.current = twice ? null : { ...p, at: e.timeStamp };
        if (twice) { if (latest.current.scale > 1) set(WHOLE); else zoom(box, DOUBLE_SCALE, p, p); }
      },
      onPointerCancel: (e: PointerEvent) => { lift(e); start.current = null; },
    },
  };
}

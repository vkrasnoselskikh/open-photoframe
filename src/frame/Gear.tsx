import { useEffect, useRef, useState } from 'react';
import { t } from '../text/ru';
import { Icon } from './icons';

const HOLD_MS = 2_000;
const HINT_MS = 3_000;

/** Шестерёнка открывается только долгим нажатием, чтобы настройки не сбили случайно. */
export function Gear({ onOpen }: { onOpen: () => void }) {
  const [hint, setHint] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  useEffect(() => {
    if (!hint) return;
    const hide = setTimeout(() => setHint(false), HINT_MS);
    return () => clearTimeout(hide);
  }, [hint]);
  const start = () => { clearTimeout(timer.current); setHint(true); timer.current = setTimeout(onOpen, HOLD_MS); };
  const stop = () => clearTimeout(timer.current);
  return (
    <>
      {hint && <span role="status">{t.settings.hold}</span>}
      <button className="round" aria-label={t.settings.gear} onPointerDown={start} onPointerUp={stop} onPointerLeave={stop} onPointerCancel={stop}
        onKeyDown={e => { if (!e.repeat && (e.key === 'Enter' || e.key === ' ')) start(); }} onKeyUp={stop} onContextMenu={e => e.preventDefault()}><Icon name="gear" /></button>
    </>
  );
}

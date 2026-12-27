import { useEffect, useRef, type ReactNode } from 'react';
import { t } from '../text/ru';

/** Окно поверх холста: Escape и щелчок мимо закрывают. */
export function Modal({ title, children, onClose, wide = false }: { title: string; children: ReactNode; onClose: () => void; wide?: boolean }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    (box.current!.querySelector<HTMLElement>('input, .main') ?? box.current!).focus();
    return () => before?.focus();
  }, []);
  return (
    <div className="veil" onPointerDown={e => { if (e.target === e.currentTarget) onClose(); }} onKeyDown={e => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } }}>
      <div ref={box} tabIndex={-1} className={wide ? 'modal wide' : 'modal'} role="dialog" aria-modal="true" aria-label={title}><h2>{title}</h2>{children}</div>
    </div>
  );
}

export function Confirm({ title, text, action, onAction, onClose }: { title: string; text: string; action: string; onAction: () => void; onClose: () => void }) {
  return <Modal title={title} onClose={onClose}><p>{text}</p><div className="line"><button className="main" onClick={onAction}>{action}</button><button onClick={onClose}>{t.common.cancel}</button></div></Modal>;
}

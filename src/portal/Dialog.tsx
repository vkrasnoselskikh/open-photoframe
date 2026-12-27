import type { ReactNode } from 'react';
import { t } from '../text/ru';

export function Dialog({ title, children, action, onAction, onClose }: { title: string; children: ReactNode; action: string; onAction: () => void; onClose: () => void }) {
  return (
    <div className="backdrop" onKeyDown={e => { if (e.key === 'Escape') onClose(); }}>
      <div className="dialog stack" role="dialog" aria-modal="true" aria-label={title}>
        <h2>{title}</h2>
        {children}
        <div className="line"><button className="primary" autoFocus onClick={onAction}>{action}</button><button onClick={onClose}>{t.common.cancel}</button></div>
      </div>
    </div>
  );
}

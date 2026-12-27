import type { ReactNode } from 'react';

/** Группа строк, как в настройках телефона: заголовок сверху, пояснение снизу. */
export function Group({ title, note, children }: { title?: string; note?: ReactNode; children: ReactNode }) {
  return <div className="group">{title && <h2>{title}</h2>}<div className="rows">{children}</div>{note && <p className="quiet">{note}</p>}</div>;
}
export function Fact({ label, value }: { label: string; value: string }) {
  return <div className="line"><span className="grow">{label}</span><span className="quiet">{value}</span></div>;
}
export function Switch({ label, on, onClick }: { label: string; on: boolean; onClick: () => void }) {
  return <button className="line" role="switch" aria-checked={on} onClick={onClick}><span className="grow">{label}</span><span className="switch" /></button>;
}

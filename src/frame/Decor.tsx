import type { Screen } from './Slideshow';

const WAVE = Array.from({ length: 22 }, (_, i) => `M-4 ${i * 9 - 4}${'l5 -5 5 5'.repeat(20)}`).join('');

/** Круги за экранами меню. При переходе между экранами они переезжают, на фото их нет. */
export function Decor({ screen }: { screen: Screen }) {
  return (
    <div className={`decor on-${screen}`} aria-hidden="true">
      <span className="disc sun" /><span className="disc ring" /><span className="disc ring thin" />
      <span className="disc wave"><svg viewBox="0 0 190 190"><path d={WAVE} fill="none" stroke="currentColor" strokeWidth="1.6" /></svg></span>
    </div>
  );
}

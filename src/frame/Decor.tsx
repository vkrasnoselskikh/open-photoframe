import type { Screen } from './Slideshow';

/** Круг из волн; angle – наклон волн в градусах. */
function Waves({ id, angle }: { id: string; angle: number }) {
  return (
    <svg>
      <pattern id={id} width="10" height="9" patternUnits="userSpaceOnUse" patternTransform={`rotate(${angle}) scale(1.3)`}>
        <path d="M-1 8 5 2 11 8" fill="none" stroke="currentColor" strokeWidth="1.6" />
      </pattern>
      <rect width="100%" height="100%" fill={`url(#${id})`} />
    </svg>
  );
}

/** Круги за экранами меню. При переходе между экранами они переезжают, на фото их нет. */
export function Decor({ screen }: { screen: Screen }) {
  return (
    <div className={`decor on-${screen}`} aria-hidden="true">
      <span className="disc sun"><Waves id="waves-sun" angle={-22} /></span><span className="disc ring" /><span className="disc ring thin" />
      <span className="disc wave"><Waves id="waves-small" angle={0} /></span>
    </div>
  );
}

import { useEffect, useRef, useState, type ReactNode } from 'react';

/** Держит в памяти только те картинки, что видны: на рамке могут быть тысячи фото. */
export function Lazy({ children }: { children: ReactNode }) {
  const box = useRef<HTMLSpanElement>(null);
  const [near, setNear] = useState(!('IntersectionObserver' in globalThis));
  useEffect(() => {
    if (!('IntersectionObserver' in globalThis)) return;
    const watcher = new IntersectionObserver(seen => setNear(seen.at(-1)!.isIntersecting), { scrollMargin: '400px' } as IntersectionObserverInit);
    watcher.observe(box.current!);
    return () => watcher.disconnect();
  }, []);
  return <span ref={box} className="art">{near && children}</span>;
}

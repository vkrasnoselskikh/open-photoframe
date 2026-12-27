import { useEffect, useRef, useState } from 'react';
import { useApp } from '../store/store';
import { t } from '../text/ru';
import { DebugPanel } from './DebugPanel';
import './debug.css';

/** Размер экрана в CSS-пикселях, как его видит приложение на планшете. */
const SCREENS = { 8: [960, 600], 11: [1280, 800], 13: [1480, 925] } as const;
const BASE = `${import.meta.env.BASE_URL}debug/`;
const BEZEL = 28;

export function Workbench() {
  const screen = useApp(s => s.world.screen);
  const portrait = useApp(s => s.world.portrait);
  const [long, short] = SCREENS[screen];
  const [width, height] = portrait ? [short, long] : [long, short];
  const stage = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0.5);

  useEffect(() => {
    const el = stage.current;
    if (!el) return;
    const fit = () => setScale(Math.max(0.2, Math.min(1, el.clientWidth / (width + BEZEL * 2), (window.innerHeight - 90) / (height + BEZEL * 2))));
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(el);
    window.addEventListener('resize', fit);
    return () => { observer.disconnect(); window.removeEventListener('resize', fit); };
  }, [width, height]);

  return (
    <div className="bench">
      <DebugPanel />
      <section className="stage">
        <p className="stage-title"><strong>{t.debug.frame}</strong> <a href={`${BASE}frame`} target="_blank" rel="noreferrer">{t.debug.openSeparately}</a></p>
        <div ref={stage}>
          <div className="device-box" style={{ width: (width + BEZEL * 2) * scale, height: (height + BEZEL * 2) * scale }}>
            <div className="device" style={{ transform: `scale(${scale})`, padding: BEZEL }}><iframe title={t.debug.frame} src={`${BASE}frame`} width={width} height={height} /></div>
          </div>
        </div>
      </section>
      <section className="phone">
        <p className="stage-title"><strong>{t.debug.portal}</strong> <a href={`${BASE}portal`} target="_blank" rel="noreferrer">{t.debug.openSeparately}</a></p>
        <iframe title={t.debug.portal} src={`${BASE}portal`} />
      </section>
    </div>
  );
}

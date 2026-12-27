import { useEffect, useRef, useState } from 'react';
import { demoPhotos, demoUsb, demoVideo, newDemoPhotos } from '../demo/photos';
import { day } from '../domain/dates';
import type { LocalLlm, World } from '../domain/types';
import { FolderButton } from '../frame/AddPhotos';
import { openDevice, type Device } from '../services/device';
import { clearBlobs } from '../store/blobs';
import { useApp, useDispatch } from '../store/store';
import { t } from '../text/ru';

const FULL_RATIO = 0.95;
const NORMAL_CAPACITY = 128e9;

export function DebugPanel() {
  const world = useApp(s => s.world);
  const connected = useApp(s => s.frame.drive.connected);
  const capacity = useApp(s => s.frame.capacityBytes);
  const used = useApp(s => s.frame.media.reduce((n, m) => n + m.bytes, 0));
  const dispatch = useDispatch();
  const device = useRef<Device>(null);
  const [listening, setListening] = useState(false);
  const [phrase, setPhrase] = useState('собери нашу свадьбу');
  const set = (patch: Partial<Omit<World, 'now' | 'cloud'>>) => dispatch({ type: 'setWorld', patch });

  useEffect(() => {
    const d = device.current = openDevice();
    d.on(e => { if (e.type === 'listening') setListening(e.on); });
    return d.close;
  }, []);

  const pickDate = (value: string) => {
    if (!value) return;
    const days = Math.round((Date.parse(`${value}T00:00:00Z`) - Date.parse(`${day(new Date().toISOString())}T00:00:00Z`)) / 86_400_000);
    set({ clockOffset: days * 86_400_000 });
  };
  const greet = () => {
    const media = demoVideo(world.now, 'newyear');
    dispatch({ type: 'sendGreeting', media, greeting: { id: `g-${crypto.randomUUID()}`, mediaId: media.id, from: 'Ани и Миши', showOn: null, status: 'new' } });
  };

  return (
    <aside className="panel-debug" aria-label={t.debug.title}>
      <h1>{t.debug.title}</h1>
      <label className="tick"><input type="checkbox" checked={world.online} onChange={e => set({ online: e.target.checked })} aria-label={t.debug.internet} />{t.debug.internet}: {world.online ? t.debug.on : t.debug.off}</label>

      <div className="group">
        <button onClick={() => device.current?.send({ type: 'usb', demo: true })}>{t.debug.usbDemo}</button>
        <FolderButton label={t.debug.usbOwn} onFiles={files => device.current?.send({ type: 'usb', files })} />
        <button onClick={() => dispatch({ type: 'addMedia', media: demoUsb(world.now).slice(0, 5).map(m => ({ ...m, id: `bt-${m.id}`, hash: `bt-${m.hash}`, folder: undefined, source: 'bluetooth' })) })}>{t.debug.bluetooth}</button>
        <button onClick={() => dispatch({ type: 'addCloudMedia', media: newDemoPhotos(world.now, 1) })}>{t.debug.fresh}</button>
        {!connected && <small>{t.debug.freshHint}</small>}
        <button onClick={greet}>{t.debug.greeting}</button>
      </div>

      <form className="group" onSubmit={e => { e.preventDefault(); device.current?.send({ type: 'phrase', text: phrase }); }}>
        <label>{t.debug.phrase}<input value={phrase} onChange={e => setPhrase(e.target.value)} /></label>
        <button type="submit" disabled={!listening || !phrase.trim()}>{t.debug.say}</button>
        <small>{listening ? t.debug.micOn : t.debug.micOff}</small>
      </form>

      <div className="group">
        <label>{t.debug.date}<input type="date" value={day(world.now)} onChange={e => pickDate(e.target.value)} /></label>
        {world.clockOffset !== 0 && <button onClick={() => set({ clockOffset: 0 })}>{t.debug.today}</button>}
        <label>{t.debug.llm}<select value={world.llm} onChange={e => set({ llm: e.target.value as LocalLlm })}>{(['fast', 'slow', 'none'] as const).map(k => <option key={k} value={k}>{t.debug.llms[k]}</option>)}</select></label>
        <label>{t.debug.screen}<select value={world.screen} onChange={e => set({ screen: Number(e.target.value) as World['screen'] })}>{[8, 11, 13].map(n => <option key={n} value={n}>{n}″</option>)}</select></label>
        <label className="tick"><input type="checkbox" checked={world.portrait} onChange={e => set({ portrait: e.target.checked })} />{t.debug.rotate}</label>
        <label className="tick"><input type="checkbox" disabled={used === 0} checked={capacity !== NORMAL_CAPACITY} onChange={e => dispatch({ type: 'setCapacity', bytes: e.target.checked ? Math.round(used / FULL_RATIO) : NORMAL_CAPACITY })} />{t.debug.full}</label>
      </div>
      <button onClick={() => { void clearBlobs(); dispatch({ type: 'reset', cloud: demoPhotos(new Date().toISOString()) }); }}>{t.debug.reset}</button>
      <small>{t.debug.note}</small>
    </aside>
  );
}

import { useEffect, useState } from 'react';
import { isNight, showPlaylist } from '../domain/selectors';
import { openDevice } from '../services/device';
import { useApp } from '../store/store';
import { AddPhotos, type Busy, type Usb } from './AddPhotos';
import { Slideshow, type Screen } from './Slideshow';
import { useIdle } from './useIdle';
import './frame.css';

const IDLE_MS = 60_000;
/** Пока выбирают фото на телефоне, экран рамки никто не трогает. */
const WAIT_IDLE_MS = 10 * 60_000;

export function FrameApp() {
  const frame = useApp(s => s.frame);
  const now = useApp(s => s.world.now);
  const [screen, setScreen] = useState<Screen>('show');
  const [awake, setAwake] = useState(false);
  const [usb, setUsb] = useState<Usb | null>(null);
  const [busy, setBusy] = useState<Busy>(null);
  const home = () => { setScreen('show'); setAwake(false); setUsb(null); setBusy(null); };
  useIdle(busy === 'wait' ? WAIT_IDLE_MS : IDLE_MS, (screen !== 'show' || awake) && busy !== 'copy', home);

  useEffect(() => {
    const device = openDevice();
    device.on(e => { if (e.type === 'usb') { setUsb(e); setAwake(true); setScreen('add'); } });
    return device.close;
  }, []);

  if (isNight(frame.settings.night, now) && screen === 'show' && !awake) {
    return <div className="frame night" data-testid="night" onPointerDown={() => setAwake(true)} />;
  }
  const playlist = showPlaylist(frame);
  const empty = playlist.length === 0;
  return (
    <main className="frame">
      {screen === 'show' && !empty && <Slideshow playlist={playlist} go={setScreen} />}
      {(screen === 'add' || (screen === 'show' && empty)) && <AddPhotos usb={usb} onUsb={setUsb} onBusy={setBusy} onOpen={() => setScreen('add')} onClose={empty ? null : home} />}
    </main>
  );
}

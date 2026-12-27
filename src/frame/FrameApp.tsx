import { useState } from 'react';
import { isNight, showPlaylist } from '../domain/selectors';
import { useApp } from '../store/store';
import { AddPhotos } from './AddPhotos';
import { Slideshow, type Screen } from './Slideshow';
import { useIdle } from './useIdle';
import './frame.css';

const IDLE_MS = 60_000;

export function FrameApp() {
  const frame = useApp(s => s.frame);
  const now = useApp(s => s.world.now);
  const [screen, setScreen] = useState<Screen>('show');
  const [awake, setAwake] = useState(false);
  useIdle(IDLE_MS, screen !== 'show' || awake, () => { setScreen('show'); setAwake(false); });

  if (isNight(frame.settings.night, now) && screen === 'show' && !awake) {
    return <div className="frame night" data-testid="night" onPointerDown={() => setAwake(true)} />;
  }
  const playlist = showPlaylist(frame);
  return (
    <main className="frame">
      {screen === 'show' && playlist.length > 0 ? <Slideshow playlist={playlist} go={setScreen} /> : <AddPhotos />}
    </main>
  );
}

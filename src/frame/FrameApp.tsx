import { useEffect, useState } from 'react';
import { isNight, showPlaylist, visibleGreeting, visibleVideos } from '../domain/selectors';
import { openDevice } from '../services/device';
import type { Id, Media } from '../domain/types';
import { locateOld } from '../services/locate';
import { takeInbox } from '../kiosk/inbox';
import { useUpdates } from '../kiosk/updates';
import { useWakeLock } from '../kiosk/wakeLock';
import { useApp, useDispatch, useKiosk, useStore } from '../store/store';
import { Ask } from './Ask';
import { GreetingCard } from './Greeting';
import { Decor } from './Decor';
import { Icon } from './icons';
import { Library, type Tab } from './Library';
import { VideoScreen } from './VideoView';
import { AddPhotos, COPYING, type Busy, type Usb } from './AddPhotos';
import { Settings } from './Settings';
import { Slideshow, type Screen } from './Slideshow';
import { useIdle } from './useIdle';
import { t } from '../text/ru';
import '@fontsource-variable/jost';
import './frame.css';

const IDLE_MS = 60_000;
/** Пока выбирают фото на телефоне, экран рамки никто не трогает. */
const PICK_IDLE_MS = 60 * 60_000;
const WAIT_IDLE_MS = 10 * 60_000;

export function FrameApp() {
  const frame = useApp(s => s.frame);
  const now = useApp(s => s.world.now);
  const kiosk = useKiosk();
  const [notice, setNotice] = useState<'copy' | 'share' | null>(() =>
    !kiosk ? null : new URLSearchParams(location.search).has('share') ? 'share' : localStorage.getItem(COPYING) ? 'copy' : null);
  const [screen, setScreen] = useState<Screen>('show');
  const [tab, setTab] = useState<Tab>('photos');
  const [awake, setAwake] = useState(false);
  const [usb, setUsb] = useState<Usb | null>(null);
  const [busy, setBusy] = useState<Busy>(null);
  const [album, setAlbum] = useState<{ title: string; ids: Id[] } | null>(null);
  const [video, setVideo] = useState<Id | null>(null);
  const [playing, setPlaying] = useState(false);
  const dispatch = useDispatch();
  const home = () => { setScreen('show'); setTab('photos'); setAlbum(null); setVideo(null); setPlaying(false); setAwake(false); setUsb(null); setBusy(null); setNotice(null); };
  useIdle(busy === 'pick' ? PICK_IDLE_MS : busy === 'wait' ? WAIT_IDLE_MS : IDLE_MS, (screen !== 'show' || awake || video !== null || notice !== null) && busy !== 'copy' && !playing, home);

  useEffect(() => {
    if (kiosk) return;
    const device = openDevice();
    device.on(e => { if (e.type === 'usb') { setUsb(e); setAwake(true); setScreen('add'); } });
    return device.close;
  }, [kiosk]);

  useEffect(() => {
    if (!kiosk) return;
    let gone = false;
    takeInbox().then(inbox => { if (inbox && !gone) { setUsb({ ...inbox, from: 'share' }); setAwake(true); setScreen('add'); } }, e => console.error(e));
    return () => { gone = true; };
  }, [kiosk]);
  const store = useStore();
  useEffect(() => {
    if (!kiosk) return;
    let gone = false;
    locateOld(store, { stopped: () => gone }).catch(e => console.error(e));
    return () => { gone = true; };
  }, [kiosk, store]);
  useEffect(() => { if (notice === 'share') history.replaceState(null, '', location.pathname); }, [notice]);
  useWakeLock();
  useUpdates(screen === 'show' && album === null && video === null && busy === null);

  const greeting = visibleGreeting(frame, now);
  const film = frame.media.find(m => m.id === video);
  // Начатое поздравление досматривают и ночью; экран гаснет после него.
  if (isNight(frame.settings.night, now) && screen === 'show' && !awake && !film) {
    return <div className="frame night" data-testid="night" onPointerDown={() => setAwake(true)} />;
  }
  const fresh = showPlaylist(frame);
  const empty = fresh.length === 0;
  const { personId } = frame.settings;
  const whom = fresh[0]?.personIds.includes(personId ?? '') ? frame.people.find(p => p.id === personId)?.name ?? undefined : undefined;
  const chosen = album ? album.ids.flatMap(id => frame.media.find(m => m.id === id) ?? []) : [];
  const watch = (title: string, media: Media[]) => { setAlbum({ title, ids: media.map(m => m.id) }); setScreen('show'); };
  const gear = <button className="round" aria-label={t.settings.gear} onClick={() => setScreen('settings')}><Icon name="gear" /></button>;
  return (
    <main className="frame">
      {(screen !== 'show' || empty) && <Decor screen={screen} />}
      {screen === 'show' && !empty && (chosen.length
        ? <Slideshow key={album!.title} title={album!.title} playlist={chosen} go={setScreen} gear={gear} onLoop={() => setAlbum(null)} />
        : <Slideshow key="fresh" title={whom} playlist={fresh} go={setScreen} gear={gear} />)}
      {screen === 'library' && <Library tab={tab} onTab={setTab} onAdd={() => setScreen('add')} onSearch={() => setScreen('ask')} onClose={home} onWatch={watch} onPlaying={setPlaying} />}
      {screen === 'ask' && <Ask onClose={() => setScreen('library')} onWatch={watch} onPlaying={setPlaying} />}
      {screen === 'settings' && <Settings onClose={home} onWatch={watch} onPlaying={setPlaying} onBusy={setBusy} />}
      {(screen === 'add' || (screen === 'show' && empty)) && <AddPhotos usb={usb} onUsb={setUsb} onBusy={setBusy} onOpen={() => setScreen('add')} onClose={empty ? null : home} onBack={empty ? null : () => { setUsb(null); setBusy(null); setScreen('library'); }} gear={gear} onVideos={empty && visibleVideos(frame, now).length ? () => { setUsb(null); setScreen('library'); } : undefined} />}
      {film && <VideoScreen media={film} onPlaying={setPlaying} onClose={() => { setVideo(null); setPlaying(false); }} />}
      {greeting && !film && busy === null && !playing && (
        <GreetingCard from={greeting.from}
          onWatch={() => { dispatch({ type: 'setGreeting', id: greeting.id, status: 'seen' }); setVideo(greeting.mediaId); }}
          onLater={() => dispatch({ type: 'setGreeting', id: greeting.id, status: 'later' })} />
      )}
      {notice && busy === null && !greeting && (
        <div className="overlay" role="dialog" aria-modal="true" aria-label={notice === 'copy' ? t.add.interrupted : t.add.shareFailed}>
          <div className="card">
            <h2>{notice === 'copy' ? t.add.interrupted : t.add.shareFailed}</h2>
            <p>{notice === 'copy' ? t.add.interruptedHint : t.add.shareFailedHint}</p>
            <button className="primary" onClick={() => { if (notice === 'copy') localStorage.removeItem(COPYING); setNotice(null); }}>{t.add.ok}</button>
          </div>
        </div>
      )}
    </main>
  );
}

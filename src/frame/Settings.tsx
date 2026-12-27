import { useEffect, useState } from 'react';
import { Face } from '../demo/Face';
import { storage } from '../domain/selectors';
import type { FrameSettings } from '../domain/types';
import { useInstall } from '../kiosk/install';
import { keepForever, space } from '../store/blobs';
import { useApp, useDispatch, useKiosk } from '../store/store';
import { t } from '../text/ru';
import { BindCode } from './BindCode';
import { Icon } from './icons';
import { PinPad } from './PinPad';

const SPEEDS = [5, 10, 30, 60, 300];

export function Settings({ onClose }: { onClose: () => void }) {
  const frame = useApp(s => s.frame);
  const llm = useApp(s => s.world.llm);
  const dispatch = useDispatch();
  const { settings } = frame;
  const [unlocked, setUnlocked] = useState(settings.pin === null);
  const [newPin, setNewPin] = useState(false);
  const change = (patch: Partial<FrameSettings>) => dispatch({ type: 'changeSettings', from: 'frame', patch });
  const kiosk = useKiosk();
  const install = useInstall();
  const [disk, setDisk] = useState<Awaited<ReturnType<typeof space>>>(null);
  useEffect(() => { if (kiosk) void keepForever().then(space).then(setDisk, () => {}); }, [kiosk, frame.media.length]);
  const known = storage(frame);
  const used = disk?.usage ?? known.used;
  const total = disk?.quota ?? frame.capacityBytes;
  const low = disk ? total - used < total * 0.1 : known.low;
  const back = <button aria-label={t.common.back} onClick={newPin ? () => setNewPin(false) : onClose}><Icon name="back" /></button>;

  if (!unlocked || newPin) {
    return (
      <section className="page"><header className="page-head">{back}</header><div className="center">
        {newPin ? <PinPad key="new" title={t.settings.newPin} onPin={pin => { change({ pin }); setNewPin(false); return true; }} />
          : <PinPad key="enter" title={t.settings.enterPin} onPin={pin => { const ok = pin === settings.pin; setUnlocked(ok); return ok; }} />}
      </div></section>
    );
  }
  const choice = (on: boolean, label: string, pick: () => void) => <button key={label} aria-pressed={on} onClick={pick}>{label}</button>;

  return (
    <section className="page">
      <header className="page-head">{back}<h1>{t.settings.title}</h1></header>
      <div className="settings">
        <div className="block"><h2>{t.settings.whom}</h2><div className="row">
          {choice(settings.personId === null, t.settings.everyone, () => change({ personId: null }))}
          {frame.people.filter(p => p.name).map(p => <button key={p.id} aria-pressed={settings.personId === p.id} onClick={() => change({ personId: p.id })}>{p.name}</button>)}
        </div></div>
        <div className="block"><h2>{t.settings.speed}</h2><div className="row">{SPEEDS.map(s => choice(settings.secondsPerPhoto === s, t.settings.every(s), () => change({ secondsPerPhoto: s })))}</div></div>
        <div className="block"><h2>{t.settings.night}</h2><div className="row">
          <button aria-pressed={settings.night.on} onClick={() => change({ night: { ...settings.night, on: !settings.night.on } })}>{settings.night.on ? t.settings.on : t.settings.off}</button>
          {settings.night.on && (['from', 'to'] as const).map(k => <label key={k} className="time">{t.settings[k]} <input type="time" value={settings.night[k]} onChange={e => e.target.value && change({ night: { ...settings.night, [k]: e.target.value } })} /></label>)}
        </div></div>
        {frame.people.length > 0 && <div className="block"><h2>{t.settings.names}</h2><p className="quiet">{kiosk ? t.settings.namesByHand : t.settings.namesHint}</p>
          {frame.people.map(p => <label key={p.id} className="name-line"><Face person={p} small /><input aria-label={t.settings.nameFor} placeholder={t.common.whoIsIt} value={p.name ?? ''} maxLength={40} onChange={e => dispatch({ type: 'namePerson', id: p.id, name: e.target.value })} /></label>)}</div>}
        {!kiosk && <div className="block"><h2>{t.settings.smart}</h2><p>{t.settings.llm[llm]}</p></div>}
        <div className="block"><h2>{t.settings.storage}</h2>{(!kiosk || disk) && <><p>{t.settings.used(used, total)}</p>{low && <p className="warn">{t.settings.low}</p>}</>}
          {kiosk && disk && (disk.persisted ? <p className="quiet">{t.settings.forever}</p> : <p className="warn">{t.settings.notForever}</p>)}</div>
        {install && <div className="block"><h2>{t.settings.app}</h2><p>{t.settings.appHint}</p><div className="row"><button className="primary" onClick={install}>{t.settings.install}</button></div></div>}
        <div className="block"><h2>{t.settings.pin}</h2><div className="row">{settings.pin === null ? <button onClick={() => setNewPin(true)}>{t.settings.setPin}</button> : <><span>{t.settings.pinOn}</span><button onClick={() => change({ pin: null })}>{t.settings.removePin}</button></>}</div></div>
        {!kiosk && <div className="block"><h2>{t.settings.cloud}</h2><p>{frame.drive.connected ? t.settings.driveOn : t.settings.driveOff}</p><BindCode /></div>}
      </div>
    </section>
  );
}

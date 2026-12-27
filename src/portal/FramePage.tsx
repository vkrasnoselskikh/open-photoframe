import { useState } from 'react';
import { inChosenFolders, relativeDay, storage } from '../domain/selectors';
import type { FrameSettings } from '../domain/types';
import { useApp, useDispatch } from '../store/store';
import { t } from '../text/ru';
import { Dialog } from './Dialog';
import { NamePeople } from './People';
import { SendGreeting } from './SendGreeting';
import { Sources } from './Sources';
import { usePortalSettings } from './usePortalSettings';

export const SPEEDS = [5, 10, 30, 60, 300];

export function FramePage() {
  const frame = useApp(s => s.frame);
  const online = useApp(s => s.world.online);
  const now = useApp(s => s.world.now);
  const dispatch = useDispatch();
  const { settings, waits, change } = usePortalSettings();
  const [unbinding, setUnbinding] = useState(false);
  const { used, low } = storage(frame);
  const Waits = ({ field }: { field: keyof FrameSettings }) => (waits(field) ? <p className="waits">{t.portal.pending}</p> : null);

  return (
    <div className="stack">
      <div>
        <h1>{settings.name}</h1>
        <p className="line"><span className={online ? 'status on' : 'status'}>{online ? t.portal.online : t.portal.offline}</span>
          <span>{t.portal.photos(frame.media.filter(m => m.kind === 'photo' && inChosenFolders(frame, m)).length)}</span>
          <span className="muted">{frame.google.lastSyncAt ? t.portal.updated(relativeDay(frame.google.lastSyncAt, now)) : t.portal.neverUpdated}</span></p>
        <Waits field="name" />
      </div>

      <section className="panel stack">
        <h2>{t.portal.showing}</h2>
        <label className="field">{t.portal.whomTitle}
          <select value={settings.personId ?? ''} onChange={e => change({ personId: e.target.value || null })}>
            <option value="">{t.portal.everyone}</option>
            {frame.people.filter(p => p.name).map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </label>
        <Waits field="personId" />
        <label className="field">{t.portal.speed}
          <select value={settings.secondsPerPhoto} onChange={e => change({ secondsPerPhoto: Number(e.target.value) })}>{SPEEDS.map(s => <option key={s} value={s}>{t.settings.every(s)}</option>)}</select>
        </label>
        <Waits field="secondsPerPhoto" />
        <div className="line">
          <label className="check"><input type="checkbox" checked={settings.night.on} onChange={e => change({ night: { ...settings.night, on: e.target.checked } })} />{t.portal.nightTitle}</label>
          {settings.night.on && <><input type="time" aria-label={`${t.portal.nightTitle} ${t.settings.from}`} value={settings.night.from} onChange={e => e.target.value && change({ night: { ...settings.night, from: e.target.value } })} />
            <input type="time" aria-label={`${t.portal.nightTitle} ${t.settings.to}`} value={settings.night.to} onChange={e => e.target.value && change({ night: { ...settings.night, to: e.target.value } })} /></>}
        </div>
        <Waits field="night" />
      </section>

      <section className="panel stack"><h2>{t.portal.sendTitle}</h2><SendGreeting /></section>
      <section className="panel stack"><h2>{t.portal.people}</h2><NamePeople /></section>
      <section className="panel stack"><h2>{t.portal.sources}</h2><Sources /></section>
      <section className="panel stack">
        <h2>{t.portal.about}</h2>
        <p>{t.settings.used(used, frame.capacityBytes)}</p>
        {low && <p className="problem">{t.settings.low}</p>}
        <div className="line"><button onClick={() => setUnbinding(true)}>{t.portal.unbind}</button><button disabled>{t.portal.addFrame} · {t.common.soon}</button></div>
      </section>
      {unbinding && <Dialog title={t.portal.unbindTitle} action={t.portal.unbind} onClose={() => setUnbinding(false)} onAction={() => dispatch({ type: 'unbind' })}><p>{t.portal.unbindText}</p></Dialog>}
    </div>
  );
}

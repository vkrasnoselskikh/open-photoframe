import { useEffect, useState, type ReactNode } from 'react';
import { Face } from '../demo/Face';
import { storage } from '../domain/selectors';
import type { FrameSettings, Media } from '../domain/types';
import { useInstall } from '../kiosk/install';
import { keepForever, space } from '../store/blobs';
import { useApp, useDispatch, useKiosk } from '../store/store';
import { t } from '../text/ru';
import { BindCode } from './BindCode';
import { Icon, type IconName } from './icons';
import { Library } from './Library';
import { PinPad } from './PinPad';

const SPEEDS = [5, 10, 30, 60, 300];
type Page = 'show' | 'night' | 'people' | 'storage' | 'pin' | 'smart' | 'cloud';
interface Props { onClose: () => void; onWatch: (title: string, media: Media[]) => void; onPlaying: (p: boolean) => void }

/** Группа строк, как в настройках телефона: заголовок сверху, пояснение снизу. */
function Group({ title, note, children }: { title?: string; note?: ReactNode; children: ReactNode }) {
  return <div className="group">{title && <h2>{title}</h2>}<div className="rows">{children}</div>{note && <p className="quiet">{note}</p>}</div>;
}
function Row({ icon, label, value, warn, onClick }: { icon?: IconName; label: string; value?: string; warn?: boolean; onClick: () => void }) {
  return <button className="line" onClick={onClick}>{icon && <span className="line-icon"><Icon name={icon} /></span>}<span className="grow">{label}</span>{value && <span className={warn ? 'warn' : 'quiet'}>{value}</span>}<Icon name="next" /></button>;
}
function Switch({ label, on, onClick }: { label: string; on: boolean; onClick: () => void }) {
  return <button className="line" role="switch" aria-checked={on} onClick={onClick}><span className="grow">{label}</span><span className="switch" /></button>;
}
function Choice({ title, options }: { title: string; options: { id: string; label: string; on: boolean; pick: () => void }[] }) {
  return (
    <div role="radiogroup" aria-label={title}><Group title={title}>
      {options.map(o => <button key={o.id} className="line" role="radio" aria-checked={o.on} onClick={o.pick}><span className="grow">{o.label}</span>{o.on && <Icon name="check" />}</button>)}
    </Group></div>
  );
}

export function Settings({ onClose, onWatch, onPlaying }: Props) {
  const frame = useApp(s => s.frame);
  const llm = useApp(s => s.world.llm);
  const dispatch = useDispatch();
  const kiosk = useKiosk();
  const install = useInstall();
  const { settings } = frame;
  const { night } = settings;
  const [unlocked, setUnlocked] = useState(settings.pin === null);
  const [newPin, setNewPin] = useState(false);
  const [page, setPage] = useState<Page | null>(null);
  const [cleaning, setCleaning] = useState(false);
  const [disk, setDisk] = useState<Awaited<ReturnType<typeof space>>>(null);
  useEffect(() => { if (kiosk) void keepForever().then(space).then(setDisk, () => {}); }, [kiosk, frame.media.length, page, cleaning]);

  const change = (patch: Partial<FrameSettings>) => dispatch({ type: 'changeSettings', from: 'frame', patch });
  const known = storage(frame);
  const used = disk?.usage ?? known.used;
  const total = disk?.quota ?? frame.capacityBytes;
  const low = disk ? total - used < total * 0.1 : known.low;
  const whom = frame.people.find(p => p.id === settings.personId)?.name ?? t.settings.everyone;

  if (cleaning) return <Library cleaning onClose={() => setCleaning(false)} onWatch={onWatch} onPlaying={onPlaying} />;

  const screen = (title: string | null, back: () => void, body: ReactNode) => (
    <section className="page" key={title}>
      <header className="page-head"><button aria-label={t.common.back} onClick={back}><Icon name="back" /></button>{title && <h1>{title}</h1>}</header>
      {body}
    </section>
  );
  if (!unlocked) return screen(null, onClose, <div className="center"><PinPad key="enter" title={t.settings.enterPin} onPin={pin => { const ok = pin === settings.pin; setUnlocked(ok); return ok; }} /></div>);
  if (newPin) return screen(null, () => setNewPin(false), <div className="center"><PinPad key="new" title={t.settings.newPin} onPin={pin => { change({ pin }); setNewPin(false); return true; }} /></div>);

  const pages: Record<Page, () => ReactNode> = {
    show: () => <>
      <Choice title={t.settings.whom} options={[
        { id: '', label: t.settings.everyone, on: settings.personId === null, pick: () => change({ personId: null }) },
        ...frame.people.flatMap(p => (p.name ? [{ id: p.id, label: p.name, on: settings.personId === p.id, pick: () => change({ personId: p.id }) }] : [])),
      ]} />
      <Choice title={t.settings.speed} options={SPEEDS.map(s => ({ id: String(s), label: t.settings.every(s), on: settings.secondsPerPhoto === s, pick: () => change({ secondsPerPhoto: s }) }))} />
    </>,
    night: () => <Group note={t.settings.nightHint}>
      <Switch label={t.settings.nightSwitch} on={night.on} onClick={() => change({ night: { ...night, on: !night.on } })} />
      {night.on && (['from', 'to'] as const).map(k => <label key={k} className="line"><span className="grow">{t.settings[k]}</span><input type="time" value={night[k]} onChange={e => e.target.value && change({ night: { ...night, [k]: e.target.value } })} /></label>)}
    </Group>,
    people: () => <Group note={frame.people.length ? kiosk ? t.settings.namesByHand : t.settings.namesHint : undefined}>
      {frame.people.map(p => <label key={p.id} className="line"><Face person={p} small /><input aria-label={t.settings.nameFor} placeholder={t.common.whoIsIt} value={p.name ?? ''} maxLength={40} onChange={e => dispatch({ type: 'namePerson', id: p.id, name: e.target.value })} /></label>)}
      {!frame.people.length && <p className="line quiet">{kiosk ? t.library.peopleByHand : t.library.peopleHint}</p>}
    </Group>,
    storage: () => <>
      {(!kiosk || disk) && <Group note={kiosk && disk ? (disk.persisted ? t.settings.forever : <span className="warn">{t.settings.notForever}</span>) : undefined}>
        <div className="line usage"><span>{t.settings.used(used, total)}</span><div className="progress"><div style={{ width: `${Math.min(100, (used / total) * 100)}%` }} /></div>{low && <span className="warn">{t.settings.low}</span>}</div>
      </Group>}
      {frame.media.length > 0 && <Group><Row icon="trash" label={t.settings.clean} onClick={() => setCleaning(true)} /></Group>}
    </>,
    pin: () => <Group note={t.settings.pinHint}>
      <Switch label={t.settings.pinSwitch} on={settings.pin !== null} onClick={() => (settings.pin === null ? setNewPin(true) : change({ pin: null }))} />
    </Group>,
    smart: () => <Group><p className="line">{t.settings.llm[llm]}</p></Group>,
    cloud: () => <Group><p className="line">{frame.drive.connected ? t.settings.driveOn : t.settings.driveOff}</p><div className="line usage"><BindCode /></div></Group>,
  };
  if (page) return screen(t.settings.pages[page], () => setPage(null), <div className="settings">{pages[page]()}</div>);

  const row = (id: Page, icon: IconName, value?: string, warn?: boolean) => <Row icon={icon} label={t.settings.pages[id]} value={value} warn={warn} onClick={() => setPage(id)} />;
  return screen(t.settings.title, onClose, (
    <div className="settings">
      {install && <Group note={t.settings.appHint}><Row icon="phone" label={t.settings.install} onClick={install} /></Group>}
      <Group>
        {row('show', 'albums', `${whom}, ${t.settings.every(settings.secondsPerPhoto)}`)}
        {row('night', 'moon', night.on ? `${night.from} – ${night.to}` : t.settings.off)}
        {row('people', 'person', frame.people.length ? String(frame.people.length) : undefined)}
      </Group>
      {!kiosk && <Group>
        {row('cloud', 'cloud')}
        {row('smart', 'search')}
      </Group>}
      <Group>
        {row('storage', 'storage', low ? t.settings.lowShort : kiosk && !disk ? undefined : t.settings.usedShort(used), low)}
        {row('pin', 'lock', settings.pin === null ? t.settings.off : t.settings.on)}
      </Group>
    </div>
  ));
}

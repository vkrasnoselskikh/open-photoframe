import { useEffect, useRef, useState, type ReactNode } from 'react';
import { demoUsb } from '../demo/photos';
import { inChosenFolders } from '../domain/selectors';
import { folderOf, importFiles, looksLikeMedia, pick, saveMedia, type ImportOptions, type ImportResult, type Picked } from '../services/importer';
import { useApp, useDispatch, useKiosk, useStore } from '../store/store';
import { t } from '../text/ru';
import { useLink } from '../kiosk/link';
import { BindCode } from './BindCode';
import { Connect } from './Connect';
import { Icon, type IconName } from './icons';
import { Qr } from './Qr';

export type Usb = { demo: true } | { demo?: false; files: Picked[]; from?: 'files' | 'share'; done?: () => Promise<void> };
type Step = 'ways' | 'usb' | 'share' | 'phone' | 'bluetooth' | 'cloud';
/** 'copy' – рамка занята; 'pick' – открыт выбор файлов; 'wait' – ждёт телефон и не должна быстро возвращаться к показу. */
export type Busy = 'copy' | 'pick' | 'wait' | null;

const BASE = import.meta.env.BASE_URL;
/** Отметка «копирование идёт»: если она осталась после запуска, его прервали. */
export const COPYING = 'photoframe-copying';
const DEMO_COPY_MS = 1_200;

interface Props { usb: Usb | null; onUsb: (u: Usb | null) => void; onBusy: (b: Busy) => void; onOpen: () => void; onClose: (() => void) | null;
  /** Стрелка «Назад»; без неё – то же, что onClose. */
  onBack?: (() => void) | null; gear?: ReactNode; onVideos?: () => void; decode?: ImportOptions['decode']; put?: ImportOptions['put'] }

export function AddPhotos({ usb, onUsb, onBusy, onOpen, onClose, onBack = onClose, gear, onVideos, decode, put }: Props) {
  const onboarded = useApp(s => s.frame.onboarded);
  const now = useApp(s => s.world.now);
  const name = useApp(s => s.frame.settings.name);
  const dispatch = useDispatch();
  const kiosk = useKiosk();
  const link = useLink();
  const files = useRef<HTMLInputElement>(null);
  const [step, setStep] = useState<Step>('ways');
  const go = (s: Step) => { setStep(s); onOpen(); onBusy(s === 'phone' || s === 'bluetooth' || s === 'cloud' ? 'wait' : null); };
  const back = () => { go('ways'); onUsb(null); };

  if (usb) return <UsbCopy key={usb.demo ? 'demo' : `${usb.from}-${usb.files.length}`} usb={usb} onBusy={onBusy} onBack={back} onDone={() => { back(); (onClose ?? onVideos)?.(); }} decode={decode} put={put} />;

  if (step !== 'ways') {
    const titles = { usb: t.add.usbWait, share: t.add.shareTitle, phone: t.add.phoneTitle, bluetooth: t.add.bluetoothTitle, cloud: kiosk ? t.add.fromCloudTitle : t.add.cloudTitle };
    return (
      <section className="page">
        <header className="page-head"><button aria-label={t.common.back} onClick={back}><Icon name="back" /></button><h1>{titles[step]}</h1></header>
        <div className="center"><div className="card">
          {step === 'usb' && <><Icon name="usb" /><p>{kiosk ? t.add.usbPickHint : t.add.usbWaitHint}</p><FolderButton onFiles={files => onUsb({ files })} onPicking={on => onBusy(on ? 'pick' : null)} /></>}
          {step === 'share' && <><Icon name="share" /><Steps items={t.add.shareSteps} /><p className="quiet">{t.add.shareNote}</p></>}
          {step === 'phone' && <><div className="row"><Qr text={`${location.origin}${BASE}debug/send`} /><Steps items={t.add.phoneSteps} /></div><a className="quiet" href={`${BASE}debug/send`} target="_blank" rel="noreferrer">{t.add.phoneLink}</a><Received source="phone" onWatch={onClose} /></>}
          {step === 'bluetooth' && <><Steps items={t.add.bluetoothSteps(name)} /><Received source="bluetooth" onWatch={onClose} /></>}
          {step === 'cloud' && link && <Connect link={link} />}
          {step === 'cloud' && kiosk && !link && <><Icon name="cloud" /><Steps items={t.add.fromCloudSteps} /><p className="quiet">{t.add.fromCloudNote}</p></>}
          {step === 'cloud' && !kiosk && <><BindCode /><a className="quiet" href={`${BASE}debug/portal`} target="_blank" rel="noreferrer">{t.add.portalLink}</a></>}
        </div></div>
      </section>
    );
  }

  const ways: [Step | 'airdrop' | 'files', IconName, string, string][] = kiosk ? [
    ['usb', 'usb', t.add.usb, t.add.usbHint], ['files', 'files', t.add.files, t.add.filesHint], ['share', 'share', t.add.share, t.add.shareHint],
    ['cloud', 'cloud', t.add.fromCloud, t.add.fromCloudHint],
  ] : [
    ['usb', 'usb', t.add.usb, t.add.usbHint], ['phone', 'phone', t.add.phone, t.add.phoneHint], ['bluetooth', 'bluetooth', t.add.bluetooth, t.add.bluetoothHint],
    ['cloud', 'cloud', t.add.cloud, t.add.cloudHint], ['airdrop', 'airdrop', t.add.airdrop, t.add.airdropHint],
  ];
  const time = new Date(now);
  return (
    <section className="page">
      <header className="page-head">
        {onBack && <button aria-label={t.common.back} onClick={onBack}><Icon name="back" /></button>}
        <h1>{t.add.title}</h1><span className="grow" />
        {!onClose && onboarded && <span className="clock">{time.getHours()}:{String(time.getMinutes()).padStart(2, '0')}</span>}
        {gear}
      </header>
      <div className="ways">
        {ways.map(([id, icon, title, hint]) => (
          <button key={id} className="way" disabled={id === 'airdrop'} onClick={() => { if (id === 'files') openPicker(files.current!, on => onBusy(on ? 'pick' : null)); else if (id !== 'airdrop') go(id); }}><Icon name={icon} />{title} <small>{hint}</small>{kiosk && !link && id === 'cloud' && <span className="soon">{t.common.soon}</span>}<Icon name="next" /></button>
        ))}
      </div>
      {kiosk && <input ref={files} type="file" multiple hidden accept="image/*,video/*" onChange={e => { const picked = pick(e.target.files ?? []); e.target.value = ''; onBusy(null); if (picked.length) { onOpen(); onUsb({ files: picked, from: 'files' }); } }} />}
      {onVideos && <div className="row"><button className="primary" onClick={onVideos}><Icon name="play" />{t.add.videos}</button></div>}
      {!onboarded && <div className="row"><button className="plain" onClick={() => dispatch({ type: 'finishOnboarding' })}>{t.add.skip}</button></div>}
    </section>
  );
}

const Steps = ({ items }: { items: string[] }) => <ol className="steps">{items.map(x => <li key={x}>{x}</li>)}</ol>;

/** Сколько фото пришло с тех пор, как открыли этот экран. */
function Received({ source, onWatch }: { source: string; onWatch: (() => void) | null }) {
  const count = useApp(s => s.frame.media.filter(m => m.source === source).length);
  const before = useRef(count);
  const n = count - before.current;
  if (n === 0) return <p className="quiet">{t.add.waiting}</p>;
  return <div className="row" role="status"><strong>{t.add.received(n)}</strong>{onWatch && <button className="primary" onClick={onWatch}>{t.add.watch}</button>}</div>;
}

/** Пока открыт системный выбор файлов, касаний не видно: предупреждаем рамку, чтобы она не ушла к показу. */
function openPicker(input: HTMLInputElement, onPicking?: (on: boolean) => void) {
  onPicking?.(true);
  input.addEventListener('cancel', () => onPicking?.(false), { once: true });
  input.click();
}

export function FolderButton({ onFiles, onPicking, label = t.add.usbPick }: { onFiles: (f: Picked[]) => void; onPicking?: (on: boolean) => void; label?: string }) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <button onClick={() => openPicker(input.current!, onPicking)}>{label}</button>
      <input ref={input} type="file" multiple hidden {...{ webkitdirectory: '' }}
        onChange={e => { onPicking?.(false); onFiles(pick(e.target.files ?? [])); e.target.value = ''; }} />
    </>
  );
}

function UsbCopy({ usb, onBusy, onBack, onDone, decode, put }: Pick<Props, 'decode' | 'put'> & { usb: Usb; onBusy: (b: Busy) => void; onBack: () => void; onDone: () => void }) {
  const now = useApp(s => s.world.now);
  const frame = useApp(s => s.frame);
  const media = frame.media.filter(m => inChosenFolders(frame, m));
  const store = useStore();
  const [progress, setProgress] = useState<[number, number] | null>(null);
  const [result, setResult] = useState<ImportResult | null>(null);

  const shared = !usb.demo && usb.from === 'share';
  const byHand = !usb.demo && usb.from !== undefined;
  const items = usb.demo ? demoUsb(now) : usb.files.filter(p => looksLikeMedia(p.file));
  const folder = (x: (typeof items)[number]) => ('file' in x ? folderOf(x) : x.folder);
  const folders = [...new Set(items.map(folder))].filter(f => f !== undefined);

  const copy = async (only?: string) => {
    onBusy('copy');
    // Присланное лежит в очереди и само продолжится, остальное человек должен повторить.
    if (store.kiosk && !shared) localStorage.setItem(COPYING, '1');
    const known = new Set(media.map(m => m.hash));
    const chosen = <T extends (typeof items)[number]>(list: T[]) => list.filter(x => !only || folder(x) === only);
    let r: ImportResult;
    if (usb.demo) {
      const all = chosen(demoUsb(now));
      for (let i = 0; i <= 10; i++) {
        setProgress([Math.round((all.length * i) / 10), all.length]);
        await new Promise(done => setTimeout(done, DEMO_COPY_MS / 10));
      }
      const fresh = all.filter(m => !known.has(m.hash));
      const fits = await saveMedia(store, fresh);
      r = { media: fresh.slice(0, fits), hashes: [], skipped: 0, duplicates: all.length - fresh.length, full: fits < fresh.length };
    } else {
      const files = only ? chosen(usb.files) : usb.files;
      setProgress([0, files.length]);
      r = await importFiles(files, { source: usb.from ?? 'usb', now, known, decode, put, save: m => saveMedia(store, m), onProgress: (a, b) => setProgress([a, b]) });
    }
    if (!shared) localStorage.removeItem(COPYING);
    if (!usb.demo && !r.full) void usb.done?.();
    setResult(r);
    onBusy(null);
  };

  // Человек уже нажал «Поделиться»: второй раз не спрашиваем.
  const started = useRef(false);
  useEffect(() => { if (shared && !started.current) { started.current = true; void copy(); } });

  if (result) {
    const n = result.media.length;
    return (
      <section className="page"><div className="center">
        <h1>{result.full ? t.add.full(n) : n ? t.add.doneTitle(n) : t.add.nothingNew}</h1>
        {result.duplicates > 0 && <p className="quiet">{t.add.duplicates(result.duplicates)}</p>}
        {result.skipped > 0 && <p className="quiet">{t.add.skipped(result.skipped)}</p>}
        <button className="primary" onClick={onDone}>{media.length ? t.add.watch : t.common.back}</button>
      </div></section>
    );
  }
  if (progress) {
    const [done, total] = progress;
    return (
      <section className="page"><div className="center" role="status">
        <h1>{t.add.copying}</h1>
        <div className="progress"><div style={{ width: `${total ? (done / total) * 100 : 0}%` }} /></div>
        <p className="numeral">{t.add.progress(done, total)}</p>{!byHand && <p className="quiet">{t.add.copyingHint}</p>}
      </div></section>
    );
  }
  return (
    <section className="page">
      <header className="page-head"><button aria-label={t.common.back} onClick={onBack}><Icon name="back" /></button>
        <h1>{items.length === 0 ? (byHand ? t.add.noneChosen : t.add.usbEmpty) : byHand ? t.add.chosen(items.length) : usb.demo ? t.add.usbFound(items.length) : t.add.usbFoundFiles(items.length)}</h1></header>
      {items.length > 0 && <div className="row"><button className="primary" onClick={() => copy()}>{t.add.copyAll}</button></div>}
      {folders.length > 1 && <><p>{t.add.orFolder}</p><div className="row">{folders.map(f => <button key={f} onClick={() => copy(f)}>{f} <span className="quiet">{items.filter(x => folder(x) === f).length}</span></button>)}</div></>}
    </section>
  );
}

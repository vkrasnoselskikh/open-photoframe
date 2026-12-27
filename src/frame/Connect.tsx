import { useEffect, useState } from 'react';
import { relativeDay } from '../domain/selectors';
import { useLinkState, type Link } from '../kiosk/link';
import { t } from '../text/ru';
import type { Busy } from './AddPhotos';
import { Qr } from './Qr';
import { Fact, Group, Switch } from './rows';

/** Пока человек стоит у рамки с телефоном, ответ нужен быстро. */
const WATCH_MS = 3_000;

/** Код для кабинета, а после привязки – как прислать ещё фото. */
export function Connect({ link }: { link: Link }) {
  const { code, bound, left, problem, share } = useLinkState(link);
  useEffect(() => {
    let gone = false;
    let timer: ReturnType<typeof setTimeout>;
    const look = async () => { await link.askCode(); await link.sync(); if (!gone) timer = setTimeout(look, WATCH_MS); };
    void look();
    return () => { gone = true; clearTimeout(timer); };
  }, [link]);

  const trouble = problem && <p className="warn" role="status">{problem === 'full' ? t.add.cloudFull : t.add.cloudOffline}</p>;
  if (!bound && !code) return trouble || null;
  const steps = bound ? t.add.cloudMore : t.add.cloudNew;
  return (
    <>
      {bound && <p>{t.add.cloudBound(bound.name, bound.owner)}</p>}
      <div className="connect">
        <Qr text={bound ? link.cabinet : `${link.cabinet}#${code!.code}`} />
        <div>
          {!bound && <p className="code" data-testid="bind-code">{code!.code.slice(0, 3)}&nbsp;{code!.code.slice(3)}</p>}
          <ol className="steps">{steps.map(x => <li key={x}>{x}</li>)}</ol>
          <p className="quiet">{link.cabinet.replace(/^https?:\/\//, '')}</p>
        </div>
      </div>
      {!bound && share && <p className="quiet">{t.add.cloudShare}</p>}
      {trouble || (bound && <p className="quiet" role="status">{left ? t.add.cloudLeft(left) : t.add.cloudIdle}</p>)}
    </>
  );
}

export function LinkSettings({ link, onBusy }: { link: Link; onBusy: (b: Busy) => void }) {
  // Человек занят телефоном: рамка не должна через минуту вернуться к показу.
  useEffect(() => { onBusy('wait'); return () => onBusy(null); }, [onBusy]);
  const { bound, lastSyncAt, share } = useLinkState(link);
  const [asking, setAsking] = useState(false);
  const [failed, setFailed] = useState(false);
  const unbind = async () => { const ok = await link.unbind(); setFailed(!ok); if (ok) setAsking(false); };
  return (
    <>
      <Group note={t.settings.modelSoon}>
        <Fact label={t.settings.gphotos} value={bound ? t.settings.gphotosYes : t.settings.gphotosNo} />
        <Fact label={t.settings.model} value={t.common.soon} />
      </Group>
      <Group note={bound && lastSyncAt ? t.settings.checked(relativeDay(lastSyncAt, new Date().toISOString())) : undefined}><div className="line usage"><Connect link={link} /></div></Group>
      <Group note={t.settings.shareHint}><Switch label={t.settings.share} on={share} onClick={() => link.setShare(!share)} /></Group>
      {bound && <Group><button className="line" onClick={() => { setFailed(false); setAsking(true); }}>{t.settings.unbind}</button></Group>}
      {asking && (
        <div className="overlay" role="dialog" aria-modal="true" aria-label={t.settings.unbindTitle}>
          <div className="card">
            <h2>{t.settings.unbindTitle}</h2>
            <p>{t.settings.unbindText}</p>
            {failed && <p className="warn" role="alert">{t.settings.unbindFail}</p>}
            <div className="row"><button className="primary" onClick={() => void unbind()}>{t.settings.unbindYes}</button><button onClick={() => setAsking(false)}>{t.common.cancel}</button></div>
          </div>
        </div>
      )}
    </>
  );
}

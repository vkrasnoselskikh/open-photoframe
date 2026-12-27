import { useEffect, useRef, useState } from 'react';
import { t } from '../text/ru';
import { api, Problem, type Frame, type Pick } from './api';

const POLL_MS = 3_000;
export interface Picking { pick: Pick | null; link: string | null; failed: boolean; choose(album?: string): Promise<void>; hide(): void }

/** Выбор снимков на странице Google Фото. */
export function usePick(frame: Frame, onChange: () => Promise<void>): Picking {
  const [pick, setPick] = useState<Pick | null>(frame.pick);
  const [link, setLink] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const change = useRef(onChange);
  change.current = onChange;

  const id = pick?.state === 'open' || pick?.state === 'ready' ? pick.id : null;
  useEffect(() => {
    if (!id) return;
    const timer = setInterval(() => { api<Omit<Pick, 'id'>>(`/picks/${id}`).then(p => { setPick({ id, ...p }); if (p.state !== 'open') void change.current(); }, e => { if (e instanceof Problem && e.status === 409) void change.current(); }); }, POLL_MS);
    return () => clearInterval(timer);
  }, [id]);

  return {
    pick, link, failed, hide: () => setPick(null),
    async choose(album) {
      // Окно открываем сразу по нажатию, иначе браузер сочтёт его рекламой.
      const tab = window.open('', '_blank');
      if (tab) tab.opener = null;
      setFailed(false);
      try {
        const { id: next, pickerUri } = await api<{ id: string; pickerUri: string }>(`/frames/${frame.id}/pick`, 'POST', { album });
        const uri = `${pickerUri}/autoclose`;
        setPick({ id: next, state: 'open', total: 0, left: 0 }); setLink(uri);
        if (tab) tab.location.href = uri;
      } catch (e) { tab?.close(); if (e instanceof Problem && e.status === 409) void onChange(); else setFailed(true); }
    },
  };
}

export function PickStatus({ picking: { pick, link, failed, hide }, online }: { picking: Picking; online: boolean }) {
  if (failed) return <p role="alert" className="note bad">{t.cabinet.offline}</p>;
  if (!pick) return null;
  const { state, total, left } = pick;
  return (
    <div className={`note ${state === 'expired' ? 'bad' : ''}`} role="status">
      <p>{state === 'open' ? t.cabinet.choosing : state === 'ready' ? t.cabinet.going(total - left, total) : state === 'done' ? (total ? t.cabinet.ready(total) : t.cabinet.none) : left ? t.cabinet.expired(left) : t.cabinet.none}</p>
      {state === 'open' && link && <a href={link} target="_blank" rel="noreferrer">{t.cabinet.openPhotos}</a>}
      {state === 'ready' && <progress max={total} value={total - left} />}
      {state === 'ready' && !online && <p className="quiet">{t.cabinet.waits}</p>}
      {(state === 'done' || state === 'expired') && <button className="text" onClick={hide}>{t.common.close}</button>}
    </div>
  );
}

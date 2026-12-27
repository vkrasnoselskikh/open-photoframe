import { useCallback, useEffect, useRef, useState } from 'react';
import { relativeDay } from '../domain/selectors';
import { Dialog } from '../portal/Dialog';
import { t } from '../text/ru';
import '../portal/portal.css';

const POLL_MS = 3_000;
/** Рамка выходит на связь раз в минуту. */
const ONLINE_MS = 3 * 60_000;
const CODE = 'photoframe-code';

interface Me { name: string; photos: boolean }
interface Pick { id: string; state: 'open' | 'ready' | 'done' | 'expired'; total: number; left: number }
interface Frame { id: string; name: string; seenAt: string; pick: Pick | null }

class Problem extends Error { status: number; constructor(status: number) { super(String(status)); this.status = status; } }
async function api<T>(path: string, method = 'GET', body?: unknown): Promise<T> {
  const r = await fetch(`/api${path}`, { method, body: body === undefined ? undefined : JSON.stringify(body) });
  if (!r.ok) throw new Problem(r.status);
  return await r.json() as T;
}

/** Код из QR лежит в адресе после «#»: до сервера он не доходит, но должен пережить вход через Google. */
function codeFromQr(): string {
  const code = /^#(\d{6})$/.exec(location.hash)?.[1];
  if (code) sessionStorage.setItem(CODE, code);
  return sessionStorage.getItem(CODE) ?? '';
}

export function CabinetApp() {
  const [code] = useState(codeFromQr);
  const [said] = useState(() => new URLSearchParams(location.search).get('problem'));
  const [me, setMe] = useState<Me | null | undefined>();
  const [frames, setFrames] = useState<Frame[]>([]);
  const [offline, setOffline] = useState(false);
  const [adding, setAdding] = useState(code !== '');

  const load = useCallback(async () => {
    try {
      const who = await api<Me>('/me');
      setFrames((await api<{ frames: Frame[] }>('/frames')).frames);
      setMe(who); setOffline(false);
    } catch (e) { if (e instanceof Problem && e.status === 401) setMe(null); else setOffline(true); }
  }, []);
  useEffect(() => {
    if (location.search || location.hash) history.replaceState(null, '', location.pathname);
    void load();
  }, [load]);

  const logout = async () => { await fetch('/auth/logout', { method: 'POST' }).catch(() => {}); await load(); };
  const bound = () => { sessionStorage.removeItem(CODE); setAdding(false); void load(); };
  return (
    <div className="portal">
      <header className="top"><strong>{t.cabinet.title}</strong>{me && <button className="link" onClick={() => void logout()}>{t.portal.signOut}</button>}</header>
      <main className="content stack">
        {offline && <p role="alert" className="problem">{t.cabinet.offline} <button onClick={() => void load()}>{t.common.retry}</button></p>}
        {said && t.cabinet.problems[said] && <p role="alert" className="problem">{t.cabinet.problems[said]}</p>}
        {me === null && <section className="stack"><h1>{t.cabinet.loginTitle}</h1><p>{t.cabinet.loginText}</p><a className="button primary" href="/auth/google">{t.portal.google}</a></section>}
        {me && <>
          {(adding || !frames.length) && <BindForm start={code} onBound={bound} onCancel={frames.length ? () => setAdding(false) : null} />}
          {frames.length > 0 && !me.photos && <section className="panel stack"><h2>{t.cabinet.accessTitle}</h2><p>{t.cabinet.accessText}</p><a className="button primary" href="/auth/google?photos=1">{t.cabinet.access}</a></section>}
          {frames.map(f => <FrameCard key={f.id} frame={f} photos={me.photos} onChange={load} />)}
          {frames.length > 0 && !adding && <button onClick={() => setAdding(true)}>{t.cabinet.addFrame}</button>}
        </>}
      </main>
    </div>
  );
}

function BindForm({ start, onBound, onCancel }: { start: string; onBound: () => void; onCancel: (() => void) | null }) {
  const [code, setCode] = useState(start);
  const [name, setName] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const submit = async () => {
    try { await api('/frames', 'POST', { code, name }); onBound(); } catch (e) {
      const status = e instanceof Problem ? e.status : 0;
      setProblem(status === 404 ? t.portal.wrong : status === 429 ? t.cabinet.tries : t.cabinet.offline);
    }
  };
  return (
    <form className="stack" onSubmit={e => { e.preventDefault(); void submit(); }}>
      <h1>{t.portal.bindTitle}</h1>
      <p className="muted">{t.cabinet.bindHint}</p>
      <input className="code-input" aria-label={t.cabinet.code} inputMode="numeric" autoComplete="off" placeholder="000 000" maxLength={9} value={code} aria-invalid={problem !== null} onChange={e => { setCode(e.target.value); setProblem(null); }} />
      <label className="field">{t.cabinet.name}<input placeholder={t.portal.namePlaceholder} value={name} maxLength={40} onChange={e => setName(e.target.value)} /></label>
      {problem && <p role="alert" className="problem">{problem}</p>}
      <div className="line"><button type="submit" className="primary" disabled={!code.trim()}>{t.portal.bind}</button>{onCancel && <button type="button" onClick={onCancel}>{t.common.cancel}</button>}</div>
    </form>
  );
}

function FrameCard({ frame, photos, onChange }: { frame: Frame; photos: boolean; onChange: () => Promise<void> }) {
  const [pick, setPick] = useState<Pick | null>(frame.pick);
  const [link, setLink] = useState<string | null>(null);
  const [problem, setProblem] = useState(false);
  const [asking, setAsking] = useState(false);
  const online = Date.now() - Date.parse(frame.seenAt) < ONLINE_MS;
  const change = useRef(onChange);
  change.current = onChange;

  const id = pick?.state === 'open' || pick?.state === 'ready' ? pick.id : null;
  useEffect(() => {
    if (!id) return;
    const timer = setInterval(() => { api<Omit<Pick, 'id'>>(`/picks/${id}`).then(p => { setPick({ id, ...p }); if (p.state !== 'open') void change.current(); }, e => { if (e instanceof Problem && e.status === 409) void change.current(); }); }, POLL_MS);
    return () => clearInterval(timer);
  }, [id]);

  const choose = async () => {
    // Окно открываем сразу по нажатию, иначе браузер сочтёт его рекламой.
    const tab = window.open('', '_blank');
    if (tab) tab.opener = null;
    setProblem(false);
    try {
      const { id: next, pickerUri } = await api<{ id: string; pickerUri: string }>(`/frames/${frame.id}/pick`, 'POST');
      const uri = `${pickerUri}/autoclose`;
      setPick({ id: next, state: 'open', total: 0, left: 0 }); setLink(uri);
      if (tab) tab.location.href = uri;
    } catch (e) { tab?.close(); if (e instanceof Problem && e.status === 409) void onChange(); else setProblem(true); }
  };
  const remove = async () => { try { await api(`/frames/${frame.id}`, 'DELETE'); setAsking(false); await onChange(); } catch { setAsking(false); setProblem(true); } };

  return (
    <section className="panel stack">
      <h2>{frame.name}</h2>
      <p className={`status ${online ? 'on' : ''}`}>{online ? t.cabinet.online : t.cabinet.seen(relativeDay(frame.seenAt, new Date().toISOString()))}</p>
      {pick?.state === 'open' && <><p role="status">{t.cabinet.choosing}</p>{link && <a href={link} target="_blank" rel="noreferrer">{t.cabinet.openPhotos}</a>}</>}
      {pick?.state === 'ready' && <><p role="status">{t.cabinet.going(pick.total - pick.left, pick.total)}</p>{!online && <p className="waits">{t.cabinet.waits}</p>}</>}
      {pick?.state === 'done' && <p role="status" className={pick.total ? 'ok' : ''}>{pick.total ? t.cabinet.ready(pick.total) : t.cabinet.none}</p>}
      {pick?.state === 'expired' && <p role="alert" className="problem">{pick.left ? t.cabinet.expired(pick.left) : t.cabinet.none}</p>}
      {problem && <p role="alert" className="problem">{t.cabinet.offline}</p>}
      {photos && <button className="primary" onClick={() => void choose()}>{t.cabinet.add}</button>}
      <button className="link" onClick={() => setAsking(true)}>{t.portal.unbind}</button>
      {asking && <Dialog title={t.portal.unbindTitle} action={t.portal.unbind} onAction={() => void remove()} onClose={() => setAsking(false)}><p>{t.portal.unbindText}</p></Dialog>}
    </section>
  );
}

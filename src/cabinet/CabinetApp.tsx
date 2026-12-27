import { useCallback, useEffect, useState } from 'react';
import { t } from '../text/ru';
import { api, Problem, type Frame, type Me } from './api';
import { Board } from './Board';
import './cabinet.css';

const CODE = 'photoframe-code';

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
  const [current, setCurrent] = useState<string | null>(null);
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
    // «В сети» должно оставаться правдой, пока кабинет открыт.
    const timer = setInterval(() => void load(), 60_000);
    return () => clearInterval(timer);
  }, [load]);

  const logout = async () => { await fetch('/auth/logout', { method: 'POST' }).catch(() => {}); await load(); };
  const bound = (id: string) => { sessionStorage.removeItem(CODE); setCurrent(id); setAdding(false); void load(); };
  const frame = frames.find(f => f.id === current) ?? frames[0];
  const problem = said && t.cabinet.problems[said];

  if (me && frame && !adding) return (
    <div className="cab">
      <Board key={frame.id} me={me} frame={frame} frames={frames} onFrame={setCurrent} onAddFrame={() => setAdding(true)} onLogout={() => void logout()} onChange={load} />
      {(offline || problem) && <p role="alert" className="note bad banner">{offline ? t.cabinet.offline : problem}</p>}
    </div>
  );
  return (
    <div className="cab gate"><main className="modal">
      {offline && <p role="alert" className="note bad">{t.cabinet.offline} <button onClick={() => void load()}>{t.common.retry}</button></p>}
      {problem && <p role="alert" className="note bad">{problem}</p>}
      {me === null && <><h1>{t.cabinet.loginTitle}</h1><p>{t.cabinet.loginText}</p><a className="button main" href="/auth/google">{t.portal.google}</a></>}
      {me && <BindForm start={code} onBound={bound} onCancel={frame ? () => setAdding(false) : null} />}
      {me && !frame && <button className="text" onClick={() => void logout()}>{t.portal.signOut}</button>}
    </main></div>
  );
}

function BindForm({ start, onBound, onCancel }: { start: string; onBound: (id: string) => void; onCancel: (() => void) | null }) {
  const [code, setCode] = useState(start);
  const [name, setName] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const submit = async () => {
    try { onBound((await api<{ id: string }>('/frames', 'POST', { code, name })).id); } catch (e) {
      const status = e instanceof Problem ? e.status : 0;
      setProblem(status === 404 ? t.portal.wrong : status === 429 ? t.cabinet.tries : t.cabinet.offline);
    }
  };
  return (
    <form onSubmit={e => { e.preventDefault(); void submit(); }}>
      <h1>{t.portal.bindTitle}</h1>
      <p className="quiet">{t.cabinet.bindHint}</p>
      <input className="digits" aria-label={t.cabinet.code} inputMode="numeric" autoComplete="off" placeholder="000 000" maxLength={9} value={code} aria-invalid={problem !== null} onChange={e => { setCode(e.target.value); setProblem(null); }} />
      <label>{t.cabinet.name}<input placeholder={t.portal.namePlaceholder} value={name} maxLength={40} onChange={e => setName(e.target.value)} /></label>
      {problem && <p role="alert" className="note bad">{problem}</p>}
      <div className="line"><button type="submit" className="main" disabled={!code.trim()}>{t.portal.bind}</button>{onCancel && <button type="button" onClick={onCancel}>{t.common.cancel}</button>}</div>
    </form>
  );
}

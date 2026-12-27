import { useState } from 'react';
import { demoVideo } from '../demo/photos';
import { day } from '../domain/dates';
import { relativeDay } from '../domain/selectors';
import type { Greeting, Media } from '../domain/types';
import { importFiles, pick } from '../services/importer';
import { useApp, useDispatch } from '../store/store';
import { t } from '../text/ru';

export function SendGreeting() {
  const now = useApp(s => s.world.now);
  const online = useApp(s => s.world.online);
  const sent = useApp(s => s.frame.greetings);
  const waiting = useApp(s => s.portal.pendingGreetings);
  const dispatch = useDispatch();
  const [from, setFrom] = useState('');
  const [kind, setKind] = useState<'newyear' | 'birthday' | 'own'>('newyear');
  const [file, setFile] = useState<File | null>(null);
  const [scheduled, setScheduled] = useState(false);
  const [date, setDate] = useState(() => day(now));
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const ready = from.trim() !== '' && (kind !== 'own' || file !== null) && (!scheduled || date !== '');

  const send = async () => {
    let media: Media | undefined;
    if (kind === 'own') media = (await importFiles(pick([file!]), { source: 'greeting', now, known: new Set() })).media.find(m => m.kind === 'video');
    else media = demoVideo(now, kind);
    if (!media) return setNote({ ok: false, text: t.portal.badVideo });
    dispatch({ type: 'sendGreeting', media, greeting: { id: `g-${crypto.randomUUID()}`, mediaId: media.id, from: from.trim(), showOn: scheduled ? date : null, status: 'new' } });
    setNote({ ok: true, text: online ? t.portal.sent : t.portal.willSend });
    setFile(null);
  };
  const state = (g: Greeting) => (g.showOn && g.showOn > day(now) ? t.portal.scheduled(relativeDay(`${g.showOn}T00:00:00`, now)) : t.portal.status[g.status]);

  return (
    <form className="stack" onSubmit={e => { e.preventDefault(); if (ready) void send(); }}>
      <label className="field" htmlFor="greeting-from">{t.portal.from}</label>
      <input id="greeting-from" placeholder={t.portal.fromPlaceholder} value={from} maxLength={40} aria-describedby="from-hint" onChange={e => { setFrom(e.target.value); setNote(null); }} />
      <p id="from-hint" className="muted">{t.portal.fromHint}</p>
      <label className="field">{t.portal.video}
        <select value={kind} onChange={e => setKind(e.target.value as typeof kind)}>
          <option value="newyear">{t.portal.demoVideos.newyear}</option><option value="birthday">{t.portal.demoVideos.birthday}</option><option value="own">{t.portal.ownVideo}</option>
        </select>
      </label>
      {kind === 'own' && <input type="file" accept="video/*" aria-label={t.portal.ownVideo} onChange={e => setFile(e.target.files?.[0] ?? null)} />}
      <div className="line">
        <label className="check"><input type="radio" name="when" checked={!scheduled} onChange={() => setScheduled(false)} />{t.portal.at_once}</label>
        <label className="check"><input type="radio" name="when" checked={scheduled} onChange={() => setScheduled(true)} />{t.portal.onDay}</label>
        {scheduled && <input type="date" aria-label={t.portal.dayLabel} min={day(now)} value={date} onChange={e => setDate(e.target.value)} />}
      </div>
      <button type="submit" className="primary" disabled={!ready}>{t.portal.send}</button>
      {note && <p role="status" className={note.ok ? 'ok' : 'problem'}>{note.text}</p>}
      {(sent.length > 0 || waiting.length > 0) && <ul className="plain">
        {waiting.map(({ greeting: g }) => <li key={g.id}>{g.from}: <span className="waits">{t.portal.willSend}</span></li>)}
        {[...sent].reverse().map(g => <li key={g.id}>{g.from}: <span className="muted">{state(g)}</span></li>)}
      </ul>}
    </form>
  );
}

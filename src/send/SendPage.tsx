import { useState } from 'react';
import { inChosenFolders } from '../domain/selectors';
import { importFiles, pick, saveMedia } from '../services/importer';
import { useApp, useStore } from '../store/store';
import { t } from '../text/ru';
import '../portal/portal.css';

/** Страница, которую телефон открывает по QR с рамки. */
export function SendPage({ decode }: { decode?: (f: File) => Promise<boolean> }) {
  const name = useApp(s => s.frame.settings.name);
  const frame = useApp(s => s.frame);
  const media = frame.media.filter(m => inChosenFolders(frame, m));
  const now = useApp(s => s.world.now);
  const store = useStore();
  const [state, setState] = useState<{ sending: [number, number] } | { sent: number; skipped: number; duplicates: number; full: boolean } | null>(null);

  const send = async (list: Iterable<File>) => {
    const files = pick(list);
    if (!files.length) return;
    setState({ sending: [0, files.length] });
    const r = await importFiles(files, { save: m => saveMedia(store, m), source: 'phone', now, known: new Set(media.map(m => m.hash)), decode, onProgress: (a, b) => setState({ sending: [a, b] }) });
    setState({ sent: r.media.length, skipped: r.skipped, duplicates: r.duplicates, full: r.full });
  };
  const sending = state !== null && 'sending' in state;

  return (
    <main className="portal narrow">
      <p className="demo-note">{t.send.demo}</p>
      <h1>{t.send.title}</h1>
      <p>{t.send.to(name)}</p>
      {state && !sending && (
        <div className="panel" role="status">
          <strong>{state.full ? t.add.full(state.sent) : t.send.sent(state.sent)}</strong>
          {state.duplicates > 0 && <p>{t.add.duplicates(state.duplicates)}</p>}
          {state.skipped > 0 && <p>{t.add.skipped(state.skipped)}</p>}
        </div>
      )}
      {sending
        ? <p role="status">{t.send.sending} {t.add.progress(...state.sending)}</p>
        : <label className="button primary">{state ? t.send.more : t.send.pick}<input aria-label={t.send.pick} className="hidden-input" type="file" multiple accept="image/*,video/*" onChange={e => { void send([...(e.target.files ?? [])]); e.target.value = ''; }} /></label>}
      <p className="muted">{t.send.privacy}</p>
    </main>
  );
}

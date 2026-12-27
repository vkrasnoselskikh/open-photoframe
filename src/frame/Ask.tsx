import { useEffect, useMemo, useRef, useState } from 'react';
import { MediaImage } from '../demo/MediaImage';
import { parseQuery } from '../domain/query-ru';
import { applyFilter, suggestQueries } from '../domain/search';
import { queryContext, visibleMedia } from '../domain/selectors';
import type { Id, Media } from '../domain/types';
import { demoLlm, LLM_TIMEOUT_MS } from '../services/model';
import { demoSpeech } from '../services/speech';
import type { Llm } from '../services/types';
import { useApp, useDispatch, useKiosk } from '../store/store';
import { t } from '../text/ru';
import { Icon } from './icons';
import { Lazy } from './Lazy';
import { Viewer } from './Viewer';

interface Props { onClose: () => void; onWatch: (title: string, media: Media[]) => void; onPlaying: (p: boolean) => void; llm?: Llm }

export function Ask({ onClose, onWatch, onPlaying, llm }: Props) {
  const frame = useApp(s => s.frame);
  const now = useApp(s => s.world.now);
  const hardware = useApp(s => s.world.llm);
  const kiosk = useKiosk();
  const dispatch = useDispatch();
  const [text, setText] = useState('');
  const [heard, setHeard] = useState(false);
  const [listening, setListening] = useState(false);
  const [asked, setAsked] = useState<string | null>(null);
  const [results, setFound] = useState<Media[]>([]);
  const [refining, setRefining] = useState(false);
  const [viewing, setViewing] = useState<{ id: Id; list: Media[] } | null>(null);
  const [naming, setNaming] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const request = useRef<AbortController | null>(null);
  const mic = useRef<AbortController | null>(null);
  useEffect(() => () => { request.current?.abort(); mic.current?.abort(); }, []);

  const found = useMemo(() => { const ids = new Set(frame.media.map(m => m.id)); return results.filter(m => ids.has(m.id)); }, [results, frame.media]);
  const media = visibleMedia(frame, now).filter(m => m.kind === 'photo');
  const ctx = queryContext(frame, now);
  const hints = suggestQueries(ctx, media);

  const search = async (phrase: string) => {
    const q = phrase.trim();
    if (!q) return;
    request.current?.abort();
    const mine = request.current = new AbortController();
    setText(q); setAsked(q); setSaved(false); setNaming(null);
    // Сначала мгновенный простой поиск, затем уточнение моделью.
    const simple = parseQuery(q, ctx);
    setFound(simple ? applyFilter(media, ctx.albums, simple) : []);
    const model = llm ?? (kiosk ? null : demoLlm(hardware));
    setRefining(model !== null);
    if (!model) return;
    const timer = setTimeout(() => mine.abort(), LLM_TIMEOUT_MS);
    const gaveUp = new Promise<never>((_, reject) => mine.signal.addEventListener('abort', reject));
    try {
      const filter = await Promise.race([model.toFilter(q, ctx, media, mine.signal), gaveUp]);
      const better = filter ? applyFilter(media, ctx.albums, filter) : [];
      if (request.current === mine && better.length) setFound(better);
    } catch { /* модель не помогла: остаётся результат простого поиска */ } finally {
      clearTimeout(timer);
      if (request.current === mine) setRefining(false);
    }
  };

  const listen = async () => {
    if (listening) { mic.current?.abort(); return; }
    const mine = mic.current = new AbortController();
    setListening(true);
    try {
      const phrase = await demoSpeech.listen(mine.signal);
      setHeard(true);
      void search(phrase);
    } catch { /* человек передумал говорить */ } finally { setListening(false); }
  };

  const save = () => {
    dispatch({ type: 'saveAlbum', album: { id: `ask-${crypto.randomUUID()}`, name: naming!.trim() || asked!, mediaIds: found.map(m => m.id), origin: 'ask', asked: asked! } });
    setNaming(null); setSaved(true);
  };

  const hintButtons = <div className="row">{hints.map(h => <button key={h} data-testid="hint" onClick={() => { setHeard(false); void search(h); }}>{h}</button>)}</div>;

  return (
    <section className="page">
      <header className="page-head"><button aria-label={t.common.back} onClick={onClose}><Icon name="back" /></button><h1>{t.ask.title}</h1><span className="grow" />
        {!kiosk && asked !== null && media.length > 0 && <button className={listening ? 'primary' : ''} onClick={listen}><Icon name="mic" />{listening ? t.ask.listening : t.ask.speak}</button>}
      </header>
      {media.length === 0 ? <div className="center"><p>{t.ask.noPhotos}</p></div> : <>
        {!kiosk && asked === null && (
          <div className="center">
            <button className={`mic-button${listening ? ' on' : ''}`} aria-label={t.ask.speak} aria-pressed={listening} onClick={listen}><Icon name="mic" /></button>
            {listening && <p role="status">{t.ask.listening}</p>}
          </div>
        )}
        <form className="ask-line" onSubmit={e => { e.preventDefault(); void search(text); }}>
          <input aria-label={heard ? t.ask.heard : t.ask.type} placeholder={kiosk ? t.ask.typeOnly : t.ask.type} value={text} maxLength={200} onChange={e => setText(e.target.value)} />
          <button type="submit" className="primary" disabled={!text.trim()}>{t.ask.find}</button>
        </form>
        {asked === null && hints.length > 0 && <div className="row"><span className="quiet">{t.ask.examples}</span>{hintButtons}</div>}

        {asked !== null && found.length > 0 && <>
          <div className="row" role="status"><strong>{t.ask.found(found.length)}</strong>{refining && <span className="quiet">{t.ask.refining}</span>}<span className="grow" />
            <button className="primary" onClick={() => onWatch(asked, found)}><Icon name="play" />{t.ask.show}</button>
            {saved ? <span>{t.ask.saved}</span> : naming === null && <button onClick={() => setNaming(asked)}>{t.ask.saveAlbum}</button>}
          </div>
          {naming !== null && <form className="ask-line" onSubmit={e => { e.preventDefault(); save(); }}><input aria-label={t.ask.albumName} value={naming} maxLength={60} onChange={e => setNaming(e.target.value)} /><button type="submit" className="primary">{t.common.save}</button></form>}
          <div className="grid">{found.map(m => <button key={m.id} className="tile" data-testid="tile" aria-label={m.place ?? t.library.allPhotos} onClick={() => setViewing({ id: m.id, list: found })}><Lazy><MediaImage media={m} /></Lazy></button>)}</div>
        </>}
        {asked !== null && found.length === 0 && (refining
          ? <div className="center" role="status"><h2>{t.ask.thinking}</h2></div>
          : <div className="center"><h2>{t.ask.nothing}</h2>{hints.length > 0 && <><p className="quiet">{t.ask.tryThese}</p>{hintButtons}</>}</div>)}
      </>}
      {viewing && <Viewer media={viewing.list} startId={viewing.id} onClose={() => setViewing(null)} onPlaying={onPlaying} />}
    </section>
  );
}

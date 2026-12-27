import { useEffect, useRef, useState } from 'react';
import { Face } from '../demo/Face';
import type { Person } from '../domain/types';
import { useApp, useDispatch } from '../store/store';
import { t } from '../text/ru';
import { usePortalSettings } from './usePortalSettings';

const DEMO_PROCESSING_MS = 2_500;

export function Processing({ onReady }: { onReady: () => void }) {
  const ready = useRef(onReady);
  ready.current = onReady;
  useEffect(() => { const timer = setTimeout(() => ready.current(), DEMO_PROCESSING_MS); return () => clearTimeout(timer); }, []);
  return <section className="stack" role="status"><h1>{t.portal.processing}</h1><p className="muted">{t.portal.processingHint}</p><div className="bar"><div /></div></section>;
}

export function NamePeople() {
  const people = useApp(s => s.frame.people);
  const online = useApp(s => s.world.online);
  if (!online) return <p className="muted">{t.portal.peopleOffline}</p>;
  return <><p className="muted">{t.portal.peopleHint}</p><div className="faces">{people.map(p => <NameField key={p.id} person={p} />)}</div></>;
}

function NameField({ person }: { person: Person }) {
  const dispatch = useDispatch();
  const [name, setName] = useState(person.name ?? '');
  return (
    <label className="name-field"><Face person={person} />
      <input aria-label={t.common.whoIsIt} placeholder={t.common.whoIsIt} value={name} maxLength={40}
        onChange={e => { setName(e.target.value); dispatch({ type: 'namePerson', id: person.id, name: e.target.value }); }} />
    </label>
  );
}

export function ChooseWhom({ onNext }: { onNext: () => void }) {
  const people = useApp(s => s.frame.people);
  const { change } = usePortalSettings();
  const pick = (personId: string | null) => { change({ personId }); onNext(); };
  return (
    <section className="stack">
      <h1>{t.portal.whomTitle}</h1>
      <div className="stack tight">
        {people.filter(p => p.name).map(p => <button key={p.id} className="source" onClick={() => pick(p.id)}><Face person={p} small /><strong className="grow">{p.name}</strong></button>)}
        <button className="source" onClick={() => pick(null)}><strong>{t.portal.everyone}</strong></button>
      </div>
    </section>
  );
}

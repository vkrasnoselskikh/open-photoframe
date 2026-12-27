import { useState } from 'react';
import { isBound } from '../domain/reducer';
import type { Provider } from '../domain/types';
import { useApp, useDispatch } from '../store/store';
import { t } from '../text/ru';
import { Bind } from './Bind';
import { FramePage } from './FramePage';
import { NamePeople, Processing, ChooseWhom } from './People';
import { Sources } from './Sources';
import './portal.css';

type Step = 'name' | 'sources' | 'processing' | 'people' | 'whom' | 'done';

export function PortalApp() {
  const account = useApp(s => s.portal.account);
  const bound = useApp(isBound);
  const connected = useApp(s => s.frame.google.connected);
  const dispatch = useDispatch();
  const [step, setStep] = useState<Step>('done');

  return (
    <div className="portal">
      <header className="top">
        <strong>{t.portal.brand}</strong>
        {account && <button className="link" onClick={() => { dispatch({ type: 'signOut' }); setStep('done'); }}>{t.portal.signOut}</button>}
      </header>
      <main className="content">
        <p className="demo-note">{t.portal.demoNote}</p>
        {!account ? <Login onPick={via => dispatch({ type: 'signIn', via })} />
          : !bound ? <Bind onBound={() => setStep('name')} />
          : step === 'name' ? <NameFrame onNext={() => setStep('sources')} />
          : step === 'sources' ? (
            <section className="stack"><h1>{t.portal.sourcesTitle}</h1><Sources />
              <button className={connected ? 'primary' : ''} onClick={() => setStep(connected ? 'processing' : 'done')}>{connected ? t.portal.next : t.portal.skip}</button></section>)
          : step === 'processing' ? <Processing onReady={() => setStep('people')} />
          : step === 'people' ? <section className="stack"><h1>{t.portal.peopleTitle}</h1><NamePeople /><button className="primary" onClick={() => setStep('whom')}>{t.portal.next}</button></section>
          : step === 'whom' ? <ChooseWhom onNext={() => setStep('done')} />
          : <FramePage />}
      </main>
    </div>
  );
}

function Login({ onPick }: { onPick: (via: Provider) => void }) {
  return (
    <section className="stack">
      <h1>{t.portal.loginTitle}</h1>
      <p>{t.portal.loginText}</p>
      <button className="primary" onClick={() => onPick('google')}>{t.portal.google}</button>
      <button onClick={() => onPick('facebook')}>{t.portal.facebook}</button>
    </section>
  );
}

function NameFrame({ onNext }: { onNext: () => void }) {
  const dispatch = useDispatch();
  const [name, setName] = useState('');
  return (
    <form className="stack" onSubmit={e => { e.preventDefault(); if (name.trim()) dispatch({ type: 'changeSettings', from: 'portal', patch: { name: name.trim() } }); onNext(); }}>
      <h1><label htmlFor="frame-name">{t.portal.nameTitle}</label></h1>
      <input id="frame-name" placeholder={t.portal.namePlaceholder} value={name} maxLength={40} onChange={e => setName(e.target.value)} />
      <button type="submit" className="primary">{t.portal.next}</button>
    </form>
  );
}

import { useState } from 'react';
import { checkBindCode } from '../domain/reducer';
import { useDispatch, useStore } from '../store/store';
import { t } from '../text/ru';

export function Bind({ onBound }: { onBound: () => void }) {
  const store = useStore();
  const dispatch = useDispatch();
  const [code, setCode] = useState('');
  const [problem, setProblem] = useState<string | null>(null);

  const submit = () => {
    const digits = code.replace(/\D/g, '');
    const state = store.get();
    const check = checkBindCode(state, digits);
    if (!state.world.online) return setProblem(t.portal.offlineBind);
    if (check !== 'ok') return setProblem(check === 'expired' ? t.portal.expired : t.portal.wrong);
    onBound();
    dispatch({ type: 'bind', code: digits });
  };

  return (
    <form className="stack" onSubmit={e => { e.preventDefault(); submit(); }}>
      <h1>{t.portal.bindTitle}</h1>
      <p className="muted">{t.portal.bindHint}</p>
      <input className="code-input" aria-label={t.portal.code} inputMode="numeric" autoComplete="one-time-code" placeholder="000 000" maxLength={9} value={code}
        aria-invalid={problem !== null} onChange={e => { setCode(e.target.value); setProblem(null); }} />
      {problem && <p role="alert" className="problem">{problem}</p>}
      <button type="submit" className="primary" disabled={!code.trim()}>{t.portal.bind}</button>
    </form>
  );
}

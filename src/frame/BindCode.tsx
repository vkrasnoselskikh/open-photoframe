import { useEffect } from 'react';
import { useApp, useDispatch } from '../store/store';
import { t } from '../text/ru';
import { Qr } from './Qr';

const randomCode = () => String(crypto.getRandomValues(new Uint32Array(1))[0] % 1_000_000).padStart(6, '0');

/** Код для кабинета. Пока он на экране, рамка сама меняет истёкший код на новый. */
export function BindCode() {
  const bindCode = useApp(s => s.frame.bindCode);
  const now = useApp(s => s.world.now);
  const boundTo = useApp(s => s.frame.boundTo);
  const dispatch = useDispatch();
  const expired = !bindCode || Date.parse(now) >= Date.parse(bindCode.expiresAt);
  useEffect(() => { if (expired && !boundTo) dispatch({ type: 'newBindCode', code: randomCode() }); }, [expired, boundTo, dispatch]);

  if (boundTo) return <p>{t.add.bound}</p>;
  if (!bindCode) return null;
  return (
    <>
      <p>{t.add.cloudSteps}</p>
      <div className="row"><Qr text={`${location.origin}${import.meta.env.BASE_URL}debug/portal`} /><div><p className="code">{bindCode.code.slice(0, 3)}&nbsp;{bindCode.code.slice(3)}</p><p className="quiet">{t.add.codeLives}</p></div></div>
    </>
  );
}

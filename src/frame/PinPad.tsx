import { useState } from 'react';
import { t } from '../text/ru';

const LENGTH = 4;

/** onPin возвращает false, если PIN не подошёл. */
export function PinPad({ title, onPin }: { title: string; onPin: (pin: string) => boolean }) {
  const [entered, setEntered] = useState('');
  const [wrong, setWrong] = useState(false);
  const press = (d: string) => {
    const pin = entered + d;
    setWrong(false);
    if (pin.length < LENGTH) return setEntered(pin);
    setEntered('');
    setWrong(!onPin(pin));
  };
  return (
    <div className="pin">
      <h2>{title}</h2>
      <p className="dots" aria-label={`${entered.length} из ${LENGTH}`}>{Array.from({ length: LENGTH }, (_, i) => <span key={i} className={i < entered.length ? 'on' : ''} />)}</p>
      <p className="warn" role="status">{wrong ? t.settings.wrongPin : '\u00a0'}</p>
      <div className="keys">{['1', '2', '3', '4', '5', '6', '7', '8', '9'].map(d => <button key={d} onClick={() => press(d)}>{d}</button>)}
        <span /><button onClick={() => press('0')}>0</button><button className="plain" onClick={() => setEntered(e => e.slice(0, -1))}>{t.settings.erase}</button></div>
    </div>
  );
}

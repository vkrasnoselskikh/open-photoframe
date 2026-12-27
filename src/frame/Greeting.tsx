import { t } from '../text/ru';
import { Icon } from './icons';

export function GreetingCard({ from, onWatch, onLater }: { from: string; onWatch: () => void; onLater: () => void }) {
  return (
    <div className="overlay" role="dialog" aria-modal="true" aria-labelledby="greeting-title">
      <div className="card">
        <Icon name="heart" />
        <h2 id="greeting-title">{t.greeting.title(from)}</h2>
        <div className="row"><button className="primary" onClick={onWatch}><Icon name="play" />{t.greeting.watch}</button><button onClick={onLater}>{t.greeting.later}</button></div>
      </div>
    </div>
  );
}

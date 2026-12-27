import { useApp, useDispatch } from '../store/store';
import { t } from '../text/ru';

export function AddPhotos() {
  const onboarded = useApp(s => s.frame.onboarded);
  const dispatch = useDispatch();
  return (
    <section className="page">
      <header className="page-head"><h1>{t.add.title}</h1></header>
      {!onboarded && <button className="big" onClick={() => dispatch({ type: 'finishOnboarding' })}>{t.add.skip}</button>}
    </section>
  );
}

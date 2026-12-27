import { useState } from 'react';
import { useApp, useDispatch } from '../store/store';
import { t } from '../text/ru';
import { Dialog } from './Dialog';
import { usePortalSettings } from './usePortalSettings';

export function Sources() {
  const connected = useApp(s => s.frame.google.connected);
  const cloud = useApp(s => s.world.cloud);
  const dispatch = useDispatch();
  const { settings, change, waits } = usePortalSettings();
  const [consent, setConsent] = useState(false);
  const folders = [...new Set(cloud.flatMap(m => m.folder ?? []))];
  const toggle = (f: string) => change({ folders: settings.folders.includes(f) ? settings.folders.filter(x => x !== f) : [...settings.folders, f] });

  return (
    <>
      <div className="stack tight">
        {connected
          ? <div className="source"><strong>{t.portal.gphotos}</strong><span className="ok">{t.portal.connected}</span></div>
          : <button className="source" onClick={() => setConsent(true)}><strong>{t.portal.gphotos}</strong><span>{t.portal.connect}</span></button>}
        {t.portal.other.map(name => <button key={name} className="source" disabled><strong>{name}</strong><span>{t.common.soon}</span></button>)}
      </div>
      {connected && folders.length > 0 && (
        <fieldset>
          <legend>{t.portal.folders}</legend>
          <div className="chips">
            <label><input type="checkbox" checked={settings.folders.length === 0} onChange={() => change({ folders: [] })} />{t.portal.foldersAll}</label>
            {folders.map(f => <label key={f}><input type="checkbox" checked={settings.folders.includes(f)} onChange={() => toggle(f)} />{f}</label>)}
          </div>
          {waits('folders') && <p className="waits">{t.portal.pending}</p>}
        </fieldset>
      )}
      {consent && <Dialog title={t.portal.consentTitle} action={t.portal.allow} onClose={() => setConsent(false)} onAction={() => { dispatch({ type: 'connectGoogle' }); setConsent(false); }}><p>{t.portal.consentText}</p></Dialog>}
    </>
  );
}

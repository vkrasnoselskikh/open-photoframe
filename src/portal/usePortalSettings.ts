import type { FrameSettings } from '../domain/types';
import { useApp, useDispatch } from '../store/store';

/** Настройки глазами кабинета: то, что на рамке, плюс ждущие изменения. */
export function usePortalSettings() {
  const onFrame = useApp(s => s.frame.settings);
  const pending = useApp(s => s.portal.pending);
  const dispatch = useDispatch();
  const settings: FrameSettings = Object.assign({}, onFrame, ...pending.map(p => p.patch));
  return {
    settings,
    waits: (key: keyof FrameSettings) => pending.some(p => key in p.patch),
    change: (patch: Partial<FrameSettings>) => dispatch({ type: 'changeSettings', from: 'portal', patch }),
  };
}

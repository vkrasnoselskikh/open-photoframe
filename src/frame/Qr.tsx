import qrcode from 'qrcode-generator';
import { t } from '../text/ru';

export function Qr({ text }: { text: string }) {
  const qr = qrcode(0, 'M');
  qr.addData(text);
  qr.make();
  const n = qr.getModuleCount();
  let d = '';
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (qr.isDark(y, x)) d += `M${x} ${y}h1v1h-1z`;
  return <svg className="qr" viewBox={`0 0 ${n} ${n}`} role="img" aria-label={t.add.qr} shapeRendering="crispEdges"><path d={d} fill="#0f1816" /></svg>;
}

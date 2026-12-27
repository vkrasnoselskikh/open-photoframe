import type { Picked } from './importer';

/** События «железа», которые в прототипе посылает панель отладки. */
export type DeviceEvent =
  | { type: 'usb'; demo: true }
  | { type: 'usb'; demo?: false; files: Picked[] }
  | { type: 'listening'; on: boolean }
  | { type: 'phrase'; text: string };

export interface Device {
  send(e: DeviceEvent): void;
  on(f: (e: DeviceEvent) => void): () => void;
  close(): void;
}

export function openDevice(): Device {
  const channel = new BroadcastChannel('photoframe-device');
  const listeners = new Set<(e: DeviceEvent) => void>();
  channel.onmessage = (e: MessageEvent<DeviceEvent>) => listeners.forEach(f => f(e.data));
  return {
    send: e => channel.postMessage(e),
    on(f) { listeners.add(f); return () => listeners.delete(f); },
    close: () => channel.close(),
  };
}

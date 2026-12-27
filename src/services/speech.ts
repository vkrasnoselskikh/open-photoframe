import { openDevice } from './device';
import type { Speech } from './types';

/** Демо: звук не записывается, фразу присылает панель отладки. */
export const demoSpeech: Speech = {
  listen: signal => new Promise((resolve, reject) => {
    const device = openDevice();
    const stop = () => {
      signal.removeEventListener('abort', cancel);
      device.send({ type: 'listening', on: false });
      device.close();
    };
    const cancel = () => { stop(); reject(signal.reason as Error); };
    device.on(e => { if (e.type === 'phrase') { stop(); resolve(e.text); } });
    signal.addEventListener('abort', cancel);
    device.send({ type: 'listening', on: true });
  }),
};

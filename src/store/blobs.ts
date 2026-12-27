import { openDB } from 'idb';

const db = () => openDB('photoframe-files', 1, { upgrade: d => { d.createObjectStore('files'); } });

export async function putBlob(key: string, blob: Blob): Promise<void> { await (await db()).put('files', blob, key); }
export async function getBlob(key: string): Promise<Blob | undefined> { return (await db()).get('files', key); }
export async function clearBlobs(): Promise<void> { await (await db()).clear('files'); }

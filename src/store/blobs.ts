import { wrap, type IDBPDatabase } from 'idb';

/** Часть браузерного StorageBucket, которая нам нужна; в типах TypeScript его ещё нет. */
interface Bucket {
  indexedDB: IDBFactory;
  getDirectory?: () => Promise<FileSystemDirectoryHandle>;
  estimate?: () => Promise<StorageEstimate>;
  persist?: () => Promise<boolean>;
  persisted?: () => Promise<boolean>;
}
interface BucketManager { open(name: string, o: { persisted: boolean; durability: 'strict' }): Promise<Bucket> }

/** Запас, чтобы списку фото и самому браузеру всегда хватало места. */
const RESERVE = 50e6;

let name = 'photos';
let opened: Promise<Bucket> | null = null;
/** Выбирает бакет; вызывать до первого обращения к файлам. */
export function useBucket(next: string): void { name = next; opened = null; }

function bucket(): Promise<Bucket> {
  return opened ??= (async () => {
    const manager = (navigator as { storageBuckets?: BucketManager }).storageBuckets;
    try { if (manager) return await manager.open(name, { persisted: true, durability: 'strict' }); } catch { /* бакеты запрещены: берём обычное хранилище */ }
    const plain = navigator.storage as StorageManager | undefined;
    return {
      indexedDB,
      getDirectory: plain?.getDirectory && (async () => (await plain.getDirectory()).getDirectoryHandle(name, { create: true })),
      estimate: plain?.estimate && (() => plain.estimate()),
      persist: plain?.persist && (() => plain.persist()),
      persisted: plain?.persisted && (() => plain.persisted()),
    };
  })();
}

/** База внутри выбранного бакета. */
export async function openBucketDb(db: string, stores: string[]): Promise<IDBPDatabase> {
  const request = (await bucket()).indexedDB.open(`${name}-${db}`, 1);
  request.onupgradeneeded = () => stores.forEach(s => request.result.createObjectStore(s));
  return wrap(request) as unknown as Promise<IDBPDatabase>;
}

interface Files {
  put(key: string, b: Blob): Promise<void>;
  get(key: string): Promise<Blob | undefined>;
  delete(key: string): Promise<void>;
  clear(): Promise<void>;
}

async function files(): Promise<Files> {
  const { getDirectory } = await bucket();
  if (getDirectory && 'createWritable' in FileSystemFileHandle.prototype) {
    const dir = await getDirectory.call(await bucket());
    return {
      async put(key, b) {
        const out = await (await dir.getFileHandle(key, { create: true })).createWritable();
        // Файл появляется целиком при закрытии: оборванная запись не оставит половину фото.
        try { await out.write(b); await out.close(); } catch (e) { await dir.removeEntry(key).catch(() => {}); throw e; }
      },
      async get(key) { try { return await (await dir.getFileHandle(key)).getFile(); } catch { return undefined; } },
      async delete(key) { try { await dir.removeEntry(key); } catch (e) { if (!(e instanceof DOMException && e.name === 'NotFoundError')) throw e; } },
      async clear() { for await (const key of (dir as unknown as { keys(): AsyncIterable<string> }).keys()) await dir.removeEntry(key, { recursive: true }); },
    };
  }
  const db = () => openBucketDb('files', ['files']);
  const using = async <T>(f: (d: IDBPDatabase) => Promise<T>) => { const d = await db(); try { return await f(d); } finally { d.close(); } };
  return {
    put: (key, b) => using(async d => { await d.put('files', b, key); }),
    get: key => using(d => d.get('files', key) as Promise<Blob | undefined>),
    delete: key => using(d => d.delete('files', key)),
    clear: () => using(d => d.clear('files')),
  };
}

export async function putBlob(key: string, blob: Blob): Promise<void> {
  const room = await space();
  if (room && room.quota - room.usage - blob.size < RESERVE) throw new DOMException('', 'QuotaExceededError');
  await (await files()).put(key, blob);
}
export async function getBlob(key: string): Promise<Blob | undefined> { return (await files()).get(key); }
export async function deleteBlob(key: string): Promise<void> { await (await files()).delete(key); }
export async function clearBlobs(): Promise<void> { await (await files()).clear(); }

export async function space(): Promise<{ usage: number; quota: number; persisted: boolean } | null> {
  const b = await bucket();
  if (!b.estimate) return null;
  const { usage = 0, quota = 0 } = await b.estimate();
  return { usage, quota, persisted: (await b.persisted?.()) ?? false };
}

/** Просит браузер не стирать фото и само приложение. Он вправе отказать. */
export async function keepForever(): Promise<void> {
  try { await (await bucket()).persist?.(); await navigator.storage?.persist?.(); } catch { /* останется как есть */ }
}

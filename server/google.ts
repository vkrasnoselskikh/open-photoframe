/** Доступ отозван или ключ больше не действует: человеку нужно подключить Google Фото снова. */
export class NeedsConsent extends Error {}
/** Сеанс выбора закончился: его фото больше не достать. */
export class PickGone extends Error {}

export const PHOTOS_SCOPE = 'https://www.googleapis.com/auth/photospicker.mediaitems.readonly';
const PICKER = 'https://photospicker.googleapis.com/v1';
const TOKEN = 'https://oauth2.googleapis.com/token';
/** Планшеты бывают до 2560 точек по длинной стороне; меньше оригинал Google не увеличивает. */
const PHOTO_SIZE = '=w2560-h2560';
const VIDEO = '=dv';

interface Token { access_token: string; refresh_token?: string; expires_in: number; scope?: string; id_token?: string }
export interface PickedItem { id: string; type: 'PHOTO' | 'VIDEO' | string; createTime?: string; mediaFile: { filename?: string; mimeType?: string; baseUrl: string } }

export function createGoogle({ clientId, clientSecret, redirect, fetch }: { clientId: string; clientSecret: string; redirect: string; fetch: typeof globalThis.fetch }) {
  const token = async (form: Record<string, string>): Promise<Token> => {
    const r = await fetch(TOKEN, { method: 'POST', body: new URLSearchParams({ client_id: clientId, client_secret: clientSecret, ...form }) });
    if (r.ok) return await r.json() as Token;
    const { error } = await r.json().catch(() => ({})) as { error?: string };
    if (error === 'invalid_grant') throw new NeedsConsent(error);
    throw new Error(`Google не выдал ключ: ${r.status} ${error ?? ''}`);
  };
  // Google объясняет словами, например, что Picker API не включён в проекте.
  const why = async (r: Response) => `Google Фото ответило ${r.status}: ${(await r.text()).slice(0, 500)}`;
  const picker = async <T>(access: string, path: string, init: RequestInit = {}): Promise<T> => {
    const r = await fetch(PICKER + path, { ...init, headers: { authorization: `Bearer ${access}`, 'content-type': 'application/json' } });
    if (r.ok) return await r.json() as T;
    if (r.status === 403 || r.status === 404) throw new PickGone(await why(r));
    throw new Error(await why(r));
  };
  return {
    consentUrl(state: string, challenge: string, photos: boolean) {
      const q = new URLSearchParams({
        client_id: clientId, redirect_uri: redirect, response_type: 'code', state, code_challenge: challenge, code_challenge_method: 'S256',
        scope: photos ? `openid profile ${PHOTOS_SCOPE}` : 'openid profile',
        // Долгий ключ Google выдаёт только вместе с явным согласием.
        ...(photos ? { access_type: 'offline', prompt: 'consent' } : { prompt: 'select_account' }),
      });
      return `https://accounts.google.com/o/oauth2/v2/auth?${q}`;
    },
    async login(code: string, verifier: string) {
      const r = await token({ grant_type: 'authorization_code', code, code_verifier: verifier, redirect_uri: redirect });
      // Ответ пришёл прямо от Google по HTTPS, поэтому подпись проверять не нужно.
      const { sub, name } = JSON.parse(Buffer.from(r.id_token!.split('.')[1], 'base64url').toString()) as { sub: string; name?: string };
      return { sub, name: name ?? 'Google', refresh: r.refresh_token, photos: (r.scope ?? '').split(' ').includes(PHOTOS_SCOPE) };
    },
    async access(refresh: string) {
      const r = await token({ grant_type: 'refresh_token', refresh_token: refresh });
      return { key: r.access_token, seconds: r.expires_in };
    },
    startPick: (access: string) => picker<{ id: string; pickerUri: string }>(access, '/sessions', { method: 'POST', body: '{}' }),
    pickReady: async (access: string, id: string) => (await picker<{ mediaItemsSet?: boolean }>(access, `/sessions/${encodeURIComponent(id)}`)).mediaItemsSet === true,
    async endPick(access: string, id: string) { await picker(access, `/sessions/${encodeURIComponent(id)}`, { method: 'DELETE' }); },
    async picked(access: string, id: string) {
      const all: PickedItem[] = [];
      let page = '';
      do {
        const r = await picker<{ mediaItems?: PickedItem[]; nextPageToken?: string }>(access, `/mediaItems?${new URLSearchParams({ sessionId: id, pageSize: '100', ...(page && { pageToken: page }) })}`);
        all.push(...r.mediaItems ?? []);
        page = r.nextPageToken ?? '';
      } while (page);
      return all;
    },
    download(access: string, baseUrl: string, kind: 'photo' | 'video') {
      const { protocol, hostname } = new URL(baseUrl);
      // Вместе с запросом уходит ключ человека: отправляем его только Google.
      if (protocol !== 'https:' || !hostname.endsWith('.googleusercontent.com')) throw new Error(`Неожиданный адрес фото: ${hostname}`);
      return fetch(baseUrl + (kind === 'video' ? VIDEO : PHOTO_SIZE), { headers: { authorization: `Bearer ${access}` } });
    },
  };
}

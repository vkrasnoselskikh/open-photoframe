/** Поддельный Google для проверок: те же адреса и ответы, что описаны в discovery-документах. */
export interface FakeGoogle {
  fetch: typeof fetch;
  /** Что человек «отметит» в Google Фото. */
  picks: { id: string; type: 'PHOTO' | 'VIDEO'; createTime: string; filename: string; bytes: Uint8Array }[];
  /** Человек нажал «Готово». */
  finish(): void;
  /** Человек отозвал доступ. */
  revoke(): void;
  /** Сеанс выбора истёк. */
  expire(): void;
  /** Какие права человек оставил на странице согласия. */
  scope: string;
  calls: string[];
  sessions: Set<string>;
  user: { sub: string; name: string };
}

export const PICKER_SCOPE = 'https://www.googleapis.com/auth/photospicker.mediaitems.readonly';
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

export function fakeGoogle(): FakeGoogle {
  let ready = false, revoked = false, expired = false, n = 0;
  const g: FakeGoogle = {
    picks: [], calls: [], sessions: new Set(), scope: `openid profile ${PICKER_SCOPE}`, user: { sub: 'g-1', name: 'Аня' },
    finish() { ready = true; }, revoke() { revoked = true; }, expire() { expired = true; },
    fetch: async (input, init) => {
      const request = new Request(input, init);
      const url = new URL(request.url);
      g.calls.push(`${request.method} ${url.host}${url.pathname}${url.search}`);
      if (url.host === 'oauth2.googleapis.com') {
        const form = new URLSearchParams(await request.text());
        if (form.get('grant_type') === 'refresh_token') return revoked ? json({ error: 'invalid_grant' }, 400) : json({ access_token: 'access', expires_in: 3600 });
        if (!form.get('code_verifier')) return json({ error: 'invalid_request' }, 400);
        const id = `x.${Buffer.from(JSON.stringify(g.user)).toString('base64url')}.x`;
        return json({ access_token: 'access', refresh_token: 'refresh-secret', expires_in: 3600, scope: g.scope, id_token: id });
      }
      if (request.headers.get('authorization') !== 'Bearer access') return json({ error: { status: 'UNAUTHENTICATED' } }, 401);
      if (url.host.endsWith('googleusercontent.com')) {
        const item = g.picks.find(p => url.pathname.startsWith(`/${p.id}=`));
        return item ? new Response(item.bytes as BodyInit, { headers: { 'content-type': item.type === 'VIDEO' ? 'video/mp4' : 'image/jpeg' } }) : new Response(null, { status: 404 });
      }
      if (url.pathname === '/v1/sessions') { const id = `s-${++n}`; ready = expired = false; g.sessions.add(id); return json({ id, pickerUri: `https://photos.google.com/picker/${id}`, mediaItemsSet: false }); }
      if (expired) return json({ error: { status: 'PERMISSION_DENIED' } }, 403);
      if (url.pathname.startsWith('/v1/sessions/')) {
        const id = url.pathname.split('/').at(-1)!;
        if (request.method === 'DELETE') { g.sessions.delete(id); return json({}); }
        return json({ id, mediaItemsSet: ready });
      }
      if (url.pathname === '/v1/mediaItems') {
        // По два на страницу: проверяем, что сервер дочитывает до конца.
        const from = Number(url.searchParams.get('pageToken') ?? 0);
        const page = g.picks.slice(from, from + 2);
        return json({
          mediaItems: page.map(p => ({ id: p.id, type: p.type, createTime: p.createTime, mediaFile: { filename: p.filename, mimeType: p.type === 'VIDEO' ? 'video/mp4' : 'image/heic', baseUrl: `https://lh3.googleusercontent.com/${p.id}` } })),
          ...(from + 2 < g.picks.length && { nextPageToken: String(from + 2) }),
        });
      }
      return json({}, 404);
    },
  };
  return g;
}

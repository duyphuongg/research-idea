import type {
  Conn, HistoryPoint, ListingsResponse, Result, ShopDetail, StatusResponse, TrackedItem,
} from './types';

// btoa only takes Latin-1; encode as UTF-8 bytes first so any password works.
export function basicAuth(user: string, password: string): string {
  const bytes = new TextEncoder().encode(`${user}:${password}`);
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return 'Basic ' + btoa(bin);
}

export class RadarApi {
  // Wrapped so fetch is never invoked with `this` = RadarApi (Chrome throws "Illegal invocation").
  constructor(private conn: Conn, private fetchImpl: typeof fetch = (...args) => fetch(...args)) {}

  private async req<T>(path: string, method = 'GET'): Promise<Result<T>> {
    const headers: Record<string, string> = { Accept: 'application/json' };
    if (this.conn.password) headers.Authorization = basicAuth(this.conn.user, this.conn.password);
    let res: Response;
    try {
      res = await this.fetchImpl(this.conn.radarUrl.replace(/\/+$/, '') + path, { method, headers });
    } catch {
      return { ok: false, error: { kind: 'offline', message: 'Không kết nối được Radar' } };
    }
    if (res.status === 401) return { ok: false, error: { kind: 'auth', message: 'Sai user/mật khẩu Radar' } };
    if (!res.ok) {
      let message = `Lỗi ${res.status}`;
      try {
        const body = await res.json();
        if (typeof body?.detail === 'string') message = body.detail;
      } catch {
        // not JSON
      }
      return { ok: false, error: { kind: res.status === 422 ? 'scope' : 'error', message } };
    }
    return { ok: true, data: (await res.json()) as T };
  }

  listings(ids: string[]) { return this.req<ListingsResponse>(`/api/ext/listings?ids=${ids.join(',')}`); }
  history(id: string) { return this.req<HistoryPoint[]>(`/api/ext/listings/${encodeURIComponent(id)}/history`); }
  shop(name: string) { return this.req<ShopDetail>(`/api/ext/shops/by-name/${encodeURIComponent(name)}`); }
  track(kind: 'listings' | 'shops', id: string, on: boolean) {
    return this.req<{ tracked: boolean }>(`/api/ext/track/${kind}/${id}`, on ? 'POST' : 'DELETE');
  }
  tracked() { return this.req<TrackedItem[]>('/api/ext/tracked?limit=10'); }
  status() { return this.req<StatusResponse>('/api/ext/status'); }
}

import { describe, expect, it, vi } from 'vitest';
import { RadarApi } from '../lib/api';
import type { KV } from '../lib/cache';
import { makeHandler } from '../lib/handler';
import type { ListingStats } from '../lib/types';

function memKV(): KV & { data: Record<string, unknown> } {
  const data: Record<string, unknown> = {};
  return {
    data,
    async get(keys) { return Object.fromEntries(keys.filter((k) => k in data).map((k) => [k, data[k]])); },
    async set(items) { Object.assign(data, items); },
    async all() { return { ...data }; },
    async remove(keys) { for (const k of keys) delete data[k]; },
    async clear() { for (const k of Object.keys(data)) delete data[k]; },
  };
}

const stat = (id: string): ListingStats => ({
  listing_id: id, title: 't', price: null, currency: null, views: 1, favorites: 1, age_days: 1, views_per_day: 1,
  d1_views: null, d7_views: null, d1_favorites: null, d7_favorites: null, tags: [], shop: null, tracked: false,
  source: 'db', updated_at: null,
});

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

describe('handler', () => {
  it('fetches only uncached ids, sends Basic auth and caches results', async () => {
    const kv = memKV();
    const fetchImpl = vi.fn(async (url: string | URL | Request, _init?: RequestInit) =>
      json({ listings: [stat('2')], quota_low: false, live_error: null }));
    let now = 1_000;
    const api = new RadarApi({ radarUrl: 'https://r.example/', user: 'radar', password: 'pw' }, fetchImpl as typeof fetch);
    const handle = makeHandler({ kv, api: async () => api, fetchImpl: fetchImpl as typeof fetch, now: () => now, openOptions: async () => {} });
    await kv.set({ 'l:1': { at: now, value: stat('1') } });

    const res = await handle({ type: 'listings', ids: ['1', '2'] });
    expect(res.ok && (res.data as { listings: ListingStats[] }).listings.map((l) => l.listing_id)).toEqual(['1', '2']);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const [url, init] = fetchImpl.mock.calls[0]!;
    expect(String(url)).toBe('https://r.example/api/ext/listings?ids=2');
    expect((init?.headers as Record<string, string>).Authorization).toBe('Basic ' + btoa('radar:pw'));
    expect(kv.data['l:2']).toBeTruthy();

    now += 7 * 3_600_000;  // cache expired: refetch both
    await handle({ type: 'listings', ids: ['1', '2'] });
    expect(String(fetchImpl.mock.calls[1]![0])).toBe('https://r.example/api/ext/listings?ids=1,2');
  });

  it('maps 401 to auth and serves stale data when offline', async () => {
    const kv = memKV();
    const now = 100_000_000;
    await kv.set({ 'l:1': { at: now - 8 * 3_600_000, value: stat('1') } });
    const unauthorized = vi.fn(async () => json({}, 401));
    const api401 = new RadarApi({ radarUrl: 'https://r', user: 'u', password: 'p' }, unauthorized as typeof fetch);
    const h401 = makeHandler({ kv, api: async () => api401, fetchImpl: unauthorized as typeof fetch, now: () => now, openOptions: async () => {} });
    const r1 = await h401({ type: 'listings', ids: ['1'] });
    expect(r1.ok).toBe(false);
    expect(!r1.ok && r1.error.kind).toBe('auth');

    const offline = vi.fn(async () => { throw new TypeError('Failed to fetch'); });
    const apiOff = new RadarApi({ radarUrl: 'https://r', user: 'u', password: 'p' }, offline as typeof fetch);
    const hOff = makeHandler({ kv, api: async () => apiOff, fetchImpl: offline as typeof fetch, now: () => now, openOptions: async () => {} });
    const r2 = await hOff({ type: 'listings', ids: ['1'] });
    expect(r2.ok && r2.stale).toBe(true);
  });

  it('track invalidates the cached listing and passes the 422 message', async () => {
    const kv = memKV();
    await kv.set({ 'l:9': { at: 1, value: stat('9') } });
    const fetchImpl = vi.fn(async () => json({ detail: 'Ngoài phạm vi Radar' }, 422));
    const api = new RadarApi({ radarUrl: 'https://r', user: 'u', password: '' }, fetchImpl as typeof fetch);
    const handle = makeHandler({ kv, api: async () => api, fetchImpl: fetchImpl as typeof fetch, now: () => 2, openOptions: async () => {} });
    const res = await handle({ type: 'track', kind: 'listings', id: '9', on: true });
    expect(!res.ok && res.error).toEqual({ kind: 'scope', message: 'Ngoài phạm vi Radar' });
    expect(kv.data['l:9']).toBeTruthy();
    expect((fetchImpl.mock.calls[0] as unknown[])[1]).toMatchObject({ method: 'POST' });
  });

  it('track removes the cached listing only after a successful track', async () => {
    const kv = memKV();
    await kv.set({ 'l:9': { at: 1, value: stat('9') } });
    const fetchImpl = vi.fn(async () => json({ tracked: true }));
    const api = new RadarApi({ radarUrl: 'https://r', user: 'u', password: '' }, fetchImpl as typeof fetch);
    const handle = makeHandler({ kv, api: async () => api, fetchImpl: fetchImpl as typeof fetch, now: () => 2, openOptions: async () => {} });
    const res = await handle({ type: 'track', kind: 'listings', id: '9', on: true });
    expect(res).toEqual({ ok: true, data: { tracked: true } });
    expect(kv.data['l:9']).toBeUndefined();
  });

  it('default fetch is called unbound, so the service worker does not hit Illegal invocation', async () => {
    vi.stubGlobal('fetch', function (this: unknown, ..._args: unknown[]) {
      if (this !== undefined && this !== globalThis) throw new TypeError('Illegal invocation');
      return Promise.resolve(json({ ok: true, remaining_today: 1, quota_low: false }));
    });
    try {
      const api = new RadarApi({ radarUrl: 'https://r', user: 'u', password: '' });
      const res = await api.status();
      expect(res).toMatchObject({ ok: true, data: { ok: true } });
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('openOptions calls the injected dep and returns ok', async () => {
    const openOptions = vi.fn(async () => {});
    const api = new RadarApi({ radarUrl: 'https://r.example/', user: 'radar', password: 'pw' }, vi.fn() as unknown as typeof fetch);
    const handle = makeHandler({ kv: memKV(), api: async () => api, fetchImpl: vi.fn() as unknown as typeof fetch, now: () => 1, openOptions });
    expect(await handle({ type: 'openOptions' })).toEqual({ ok: true, data: null });
    expect(openOptions).toHaveBeenCalledTimes(1);
  });

  describe('shop cache', () => {
    const shopData = { id: 5, name: 'MyShop', url: null, sold_count: 10, sold_per_day_7d: 1, tracked: false,
      source: 'db', history: [], quota_low: false };
    const mk = (kv: KV, fetchImpl: typeof fetch, now: () => number) => {
      const api = new RadarApi({ radarUrl: 'https://r', user: 'u', password: 'p' }, fetchImpl);
      return makeHandler({ kv, api: async () => api, fetchImpl, now, openOptions: async () => {} });
    };

    it('serves a fresh cache hit without a network call', async () => {
      const kv = memKV();
      await kv.set({ 's:myshop': { at: 1_000, value: shopData } });
      const f = vi.fn(async () => json({}));
      const res = await mk(kv, f as typeof fetch, () => 2_000)({ type: 'shop', name: 'MyShop' });
      expect(res.ok && res.data).toEqual(shopData);
      expect(f).not.toHaveBeenCalled();
    });

    it('caches a successful response, then serves stale when offline', async () => {
      const kv = memKV();
      let now = 1_000;
      let online = true;
      const f = vi.fn(async () => { if (!online) throw new TypeError('down'); return json(shopData); });
      const h = mk(kv, f as typeof fetch, () => now);
      await h({ type: 'shop', name: 'MyShop' });
      expect(kv.data['s:myshop']).toBeTruthy();
      now += 7 * 3_600_000;
      online = false;
      const res = await h({ type: 'shop', name: 'MyShop' });
      expect(res.ok && res.stale).toBe(true);
      expect(res.ok && res.cachedAt).toBe(1_000);
      expect(res.ok && res.data).toEqual(shopData);
    });

    it('returns the offline error when nothing is cached', async () => {
      const f = vi.fn(async () => { throw new TypeError('down'); });
      const res = await mk(memKV(), f as typeof fetch, () => 1)({ type: 'shop', name: 'x' });
      expect(!res.ok && res.error.kind).toBe('offline');
    });
  });

  describe('cache sweep, write failures and hardening', () => {
    const H = 3_600_000;
    const TTL2 = 12 * H;
    const mk = (kv: KV, f: typeof fetch, now: () => number) =>
      makeHandler({ kv, api: async () => new RadarApi({ radarUrl: 'https://r', user: 'u', password: 'p' }, f),
        fetchImpl: f, now, openOptions: async () => {} });
    const okListings = (ids: string[]) =>
      vi.fn(async () => json({ listings: ids.map(stat), quota_low: false, live_error: null }));

    it('evicts l:/s: entries older than 2x TTL, once an hour', async () => {
      const kv = memKV();
      const now = 100 * H;
      await kv.set({
        'l:old': { at: now - TTL2 - 1, value: 1 }, 'l:new': { at: now - TTL2 + 1000, value: 1 },
        's:old': { at: now - TTL2 - 1, value: 1 }, other: { at: 0, value: 1 },
      });
      const h = mk(kv, okListings(['5']) as typeof fetch, () => now);
      await h({ type: 'listings', ids: ['5'] });
      expect(Object.keys(kv.data).sort()).toEqual(['l:5', 'l:new', 'meta:sweptAt', 'other']);

      await kv.set({ 'l:stale2': { at: 0, value: 1 } });  // within the hour: no new sweep
      await h({ type: 'listings', ids: ['5'] });
      expect(kv.data['l:stale2']).toBeTruthy();
    });

    it('sweeps again after an hour', async () => {
      const kv = memKV();
      let now = 100 * H;
      const h = mk(kv, okListings(['5']) as typeof fetch, () => now);
      await h({ type: 'listings', ids: ['5'] });
      await kv.set({ 'l:stale2': { at: 0, value: 1 } });
      now += H;
      await h({ type: 'listings', ids: ['5'] });
      expect(kv.data['l:stale2']).toBeUndefined();
    });

    it('still returns fetched data when the cache write fails', async () => {
      const kv = memKV();
      kv.set = async () => { throw new Error('QUOTA_BYTES exceeded'); };
      const res = await mk(kv, okListings(['7']) as typeof fetch, () => 5)({ type: 'listings', ids: ['7'] });
      expect(res.ok && (res.data as { listings: ListingStats[] }).listings[0]!.listing_id).toBe('7');
    });

    it('rejects non-numeric listing and shop ids without calling the API', async () => {
      const f = vi.fn(async () => json({}));
      const h = mk(memKV(), f as typeof fetch, () => 1);
      const bad = { ok: false, error: { kind: 'error', message: 'Id không hợp lệ' } };
      expect(await h({ type: 'listings', ids: ['1', '../x'] })).toEqual(bad);
      expect(await h({ type: 'history', id: '1/../../x' })).toEqual(bad);
      expect(await h({ type: 'track', kind: 'shops', id: 'abc', on: true })).toEqual(bad);
      expect(await h({ type: 'track', kind: 'listings', id: '1?x=1', on: false })).toEqual(bad);
      expect(await h({ type: 'track', kind: '../..' as 'shops', id: '1', on: true })).toEqual(bad);
      expect(f).not.toHaveBeenCalled();
    });

    it('zips only i.etsystatic.com images', async () => {
      const f = vi.fn(async () => new Response(new Uint8Array([1, 2, 3])));
      const h = mk(memKV(), f as typeof fetch, () => 1);
      const res = await h({ type: 'zip', urls: [
        'https://i.etsystatic.com/a.jpg', 'https://evil.example/b.jpg', 'http://i.etsystatic.com/c.jpg',
        'https://i.etsystatic.com.evil.example/d.jpg', 'not a url',
      ] });
      expect(res.ok).toBe(true);
      expect(f.mock.calls.map((c) => String((c as unknown[])[0]))).toEqual(['https://i.etsystatic.com/a.jpg']);
      const none = await h({ type: 'zip', urls: ['https://evil.example/b.jpg'] });
      expect(none.ok).toBe(false);
    });

    it('encodes shop names and non-Latin-1 passwords in requests', async () => {
      const f = vi.fn(async (_u: string | URL | Request, _i?: RequestInit) => json({}));
      const api = new RadarApi({ radarUrl: 'https://r', user: 'u', password: 'mật khẩu €' }, f as typeof fetch);
      await api.shop('a/b?c d');
      expect(String(f.mock.calls[0]![0])).toBe('https://r/api/ext/shops/by-name/a%2Fb%3Fc%20d');
      const auth = (f.mock.calls[0]![1]?.headers as Record<string, string>).Authorization!;
      const bytes = Uint8Array.from(atob(auth.slice(6)), (c) => c.charCodeAt(0));
      expect(new TextDecoder().decode(bytes)).toBe('u:mật khẩu €');
    });
  });
});

import JSZip from 'jszip';
import type { RadarApi } from './api';
import { readCache, sweepCache, writeCache, type KV } from './cache';
import type { Request } from './messages';
import type { ListingStats, ListingsResponse, Result, ShopDetail } from './types';

interface Deps { kv: KV; api: () => Promise<RadarApi>; fetchImpl: typeof fetch; now: () => number;
  openOptions: () => Promise<void> }

const ID_RE = /^\d+$/;
const ZIP_ORIGIN = 'https://i.etsystatic.com';
const BAD_ID: Result<never> = { ok: false, error: { kind: 'error', message: 'Id không hợp lệ' } };
const validId = (id: unknown): id is string => typeof id === 'string' && ID_RE.test(id);
const key = (id: string) => `l:${id}`;
const shopKey = (name: string) => `s:${name.toLowerCase()}`;
const ordered = (ids: string[], got: Record<string, ListingStats>): ListingStats[] =>
  ids.flatMap((id) => (got[id] ? [got[id]] : []));

export function makeHandler(deps: Deps) {
  async function listings(ids: string[]): Promise<Result<ListingsResponse>> {
    const now = deps.now();
    const { fresh, stale } = await readCache<ListingStats>(deps.kv, ids.map(key), now);
    const missing = ids.filter((id) => !(key(id) in fresh));
    let quotaLow = false;
    let liveError: string | null = null;
    const got: Record<string, ListingStats> = {};
    for (const id of ids) {
      const hit = fresh[key(id)];
      if (hit) got[id] = hit;
    }
    if (missing.length) {
      const res = await (await deps.api()).listings(missing);
      if (!res.ok) {
        const staleHits = missing.filter((id) => stale[key(id)]);
        if (res.error.kind === 'offline' && (staleHits.length || Object.keys(got).length)) {
          for (const id of staleHits) got[id] = stale[key(id)]!.value;
          const oldest = Math.min(...staleHits.map((id) => stale[key(id)]!.at), now);
          return { ok: true, stale: true, cachedAt: oldest,
            data: { listings: ordered(ids, got), quota_low: false, live_error: null } };
        }
        return res;
      }
      quotaLow = res.data.quota_low;
      liveError = res.data.live_error;
      const toCache: Record<string, ListingStats> = {};
      for (const l of res.data.listings) {
        got[l.listing_id] = l;
        if (l.source !== null) toCache[key(l.listing_id)] = l;
      }
      await writeCache(deps.kv, toCache, now);
    }
    return { ok: true, data: { listings: ordered(ids, got), quota_low: quotaLow, live_error: liveError } };
  }

  async function shop(name: string): Promise<Result<ShopDetail>> {
    const now = deps.now();
    const k = shopKey(name);
    const { fresh, stale } = await readCache<ShopDetail>(deps.kv, [k], now);
    if (fresh[k]) return { ok: true, data: fresh[k] };
    const res = await (await deps.api()).shop(name);
    if (res.ok) {
      await writeCache(deps.kv, { [k]: res.data }, now);
      return res;
    }
    const old = stale[k];
    if (res.error.kind === 'offline' && old) return { ok: true, stale: true, cachedAt: old.at, data: old.value };
    return res;
  }

  async function zip(urls: string[]): Promise<Result<string>> {
    const z = new JSZip();
    let i = 0;
    const allowed = urls.filter((u) => {
      try { return new URL(u).origin === ZIP_ORIGIN; } catch { return false; }
    });
    for (const url of allowed) {
      try {
        const res = await deps.fetchImpl(url);
        if (res.ok) z.file(`image-${++i}.jpg`, await res.arrayBuffer());
      } catch {
        // skip an image that fails
      }
    }
    if (i === 0) return { ok: false, error: { kind: 'error', message: 'Không tải được ảnh nào' } };
    return { ok: true, data: await z.generateAsync({ type: 'base64' }) };
  }

  return async function handle(req: Request): Promise<Result<unknown>> {
    const api = () => deps.api();
    if (req.type === 'listings' || req.type === 'shop') await sweepCache(deps.kv, deps.now());
    switch (req.type) {
      case 'listings':
        if (!Array.isArray(req.ids) || !req.ids.every(validId)) return BAD_ID;
        return listings(req.ids);
      case 'history':
        if (!validId(req.id)) return BAD_ID;
        return (await api()).history(req.id);
      case 'shop':
        if (typeof req.name !== 'string' || !req.name) return BAD_ID;
        return shop(req.name);
      case 'track': {
        if (!validId(req.id) || (req.kind !== 'listings' && req.kind !== 'shops')) return BAD_ID;
        const res = await (await api()).track(req.kind, req.id, req.on);
        if (res.ok && req.kind === 'listings') await deps.kv.remove([key(req.id)]);
        if (res.ok && req.kind === 'shops' && req.name) await deps.kv.remove([shopKey(req.name)]);
        return res;
      }
      case 'tracked': return (await api()).tracked();
      case 'status': return (await api()).status();
      case 'zip': return zip(Array.isArray(req.urls) ? req.urls : []);
      case 'openOptions': await deps.openOptions(); return { ok: true, data: null };
      case 'clearCache': await deps.kv.clear(); return { ok: true, data: null };
      default: return { ok: false, error: { kind: 'error', message: 'Yêu cầu không hợp lệ' } };
    }
  };
}

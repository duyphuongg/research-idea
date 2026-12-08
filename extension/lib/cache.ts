export interface KV {
  get(keys: string[]): Promise<Record<string, unknown>>;
  all(): Promise<Record<string, unknown>>;
  set(items: Record<string, unknown>): Promise<void>;
  remove(keys: string[]): Promise<void>;
  clear(): Promise<void>;
}

export const TTL_MS = 6 * 3600 * 1000;
interface Entry<T> { at: number; value: T }

export async function readCache<T>(kv: KV, keys: string[], now: number, ttl = TTL_MS) {
  const raw = await kv.get(keys);
  const fresh: Record<string, T> = {};
  const stale: Record<string, Entry<T>> = {};
  for (const [k, v] of Object.entries(raw)) {
    const e = v as Entry<T>;
    if (!e || typeof e.at !== 'number') continue;
    if (now - e.at <= ttl) fresh[k] = e.value;
    else stale[k] = e;
  }
  return { fresh, stale };
}

// A failed write (quota, storage error) must not lose data we already fetched.
export async function writeCache<T>(kv: KV, items: Record<string, T>, now: number): Promise<void> {
  try {
    await kv.set(Object.fromEntries(Object.entries(items).map(([k, value]) => [k, { at: now, value }])));
  } catch {
    // cache is best-effort
  }
}

export const SWEEP_KEY = 'meta:sweptAt';
export const SWEEP_EVERY_MS = 3600 * 1000;

// Drop "l:"/"s:" entries older than 2x TTL, at most once an hour (the last sweep time is stored under SWEEP_KEY).
export async function sweepCache(kv: KV, now: number, ttl = TTL_MS): Promise<void> {
  try {
    const last = (await kv.get([SWEEP_KEY]))[SWEEP_KEY];
    if (typeof last === 'number' && now - last < SWEEP_EVERY_MS) return;
    const all = await kv.all();
    const dead = Object.entries(all)
      .filter(([k, v]) => (k.startsWith('l:') || k.startsWith('s:'))
        && (typeof (v as Entry<unknown>)?.at !== 'number' || now - (v as Entry<unknown>).at > 2 * ttl))
      .map(([k]) => k);
    if (dead.length) await kv.remove(dead);
    await kv.set({ [SWEEP_KEY]: now });
  } catch {
    // best-effort
  }
}

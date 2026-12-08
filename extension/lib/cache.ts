export interface KV {
  get(keys: string[]): Promise<Record<string, unknown>>;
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

export async function writeCache<T>(kv: KV, items: Record<string, T>, now: number): Promise<void> {
  await kv.set(Object.fromEntries(Object.entries(items).map(([k, value]) => [k, { at: now, value }])));
}

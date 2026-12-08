import { browser } from 'wxt/browser';
import { RadarApi } from '@/lib/api';
import type { KV } from '@/lib/cache';
import { makeHandler } from '@/lib/handler';
import type { Request } from '@/lib/messages';
import { loadConn, migrateLegacySettings } from '@/lib/settings';

// Cache entries live in storage.local under the "l:" (listings) and "s:" (shops) prefixes; clear() removes only those, so the connection survives.
const cacheKV: KV = {
  get: (keys) => browser.storage.local.get(keys) as Promise<Record<string, unknown>>,
  set: (items) => browser.storage.local.set(items),
  remove: (keys) => browser.storage.local.remove(keys),
  async all() { return (await browser.storage.local.get(null)) as Record<string, unknown>; },
  async clear() {
    const all = (await browser.storage.local.get(null)) as Record<string, unknown>;
    await browser.storage.local.remove(Object.keys(all).filter((k) => k.startsWith('l:') || k.startsWith('s:')));
  },
};

export default defineBackground(() => {
  // Content scripts must never reach storage.local (it holds the password); only trusted contexts can after this.
  void browser.storage.local.setAccessLevel?.({ accessLevel: 'TRUSTED_CONTEXTS' });
  const migrated = migrateLegacySettings().catch(() => {});
  const handle = makeHandler({
    kv: cacheKV,
    api: async () => { await migrated; return new RadarApi(await loadConn()); },
    fetchImpl: (...args) => fetch(...args),
    now: () => Date.now(),
    openOptions: () => browser.runtime.openOptionsPage(),
  });
  browser.runtime.onMessage.addListener((req: Request, _sender, sendResponse) => {
    handle(req).then(sendResponse, (e) => sendResponse({ ok: false, error: { kind: 'error', message: String(e) } }));
    return true; // keep the channel open for the async answer
  });
});

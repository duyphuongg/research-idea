import { Batcher } from '@/lib/batcher';
import { findCards } from '@/lib/etsy-dom';
import { send } from '@/lib/messages';
import { loadDisplay, onDisplayChanged } from '@/lib/settings';
import type { ListingsResponse } from '@/lib/types';
import { Panel } from './Panel';
import { mountShadow } from './shadow';
import { StatsBar } from './StatsBar';
import { store } from './store';

const DONE = 'data-radar-done';

export default defineContentScript({
  matches: ['https://www.etsy.com/*'],
  runAt: 'document_idle',
  async main() {
    const settings = await loadDisplay();
    store.setSettings(settings);
    onDisplayChanged((s) => store.setSettings(s));
    if (!settings.enabled) return;

    if (settings.showPanel) {
      const host = document.createElement('div');
      host.id = 'pod-radar-panel';
      document.body.appendChild(host);
      mountShadow(host, <Panel />);
    }

    const batcher = new Batcher(async (ids) => {
      let res: Awaited<ReturnType<typeof send<ListingsResponse>>>;
      try {
        res = await send<ListingsResponse>({ type: 'listings', ids });
      } catch {
        res = { ok: false, error: { kind: 'offline', message: 'Không kết nối được Radar' } };
      }
      if (!res.ok) {
        store.setError(res.error);
        batcher.forget(ids); // retry on the next scan
        return;
      }
      store.setError(null);
      store.setQuotaLow(res.data.quota_low);
      store.setLiveError(res.data.live_error);
      store.setStaleAt(res.stale ? res.cachedAt ?? null : null);
      store.setMany(res.data.listings);
    });

    const scan = () => {
      if (!store.settings.showCards) return;
      const all = findCards(document);
      const cards = all.filter((c) => !c.el.hasAttribute(DONE));
      for (const c of cards) {
        c.el.setAttribute(DONE, '');
        const host = document.createElement('div');
        c.mount.appendChild(host);
        mountShadow(host, <StatsBar id={c.id} card={c.el} />);
      }
      // Batcher dedupes ids already requested; failed ids were forgotten, so cards without data get retried here.
      batcher.add([...cards, ...all.filter((c) => c.el.hasAttribute(DONE) && !store.get(c.id))].map((c) => c.id));
    };

    onDisplayChanged(() => scan()); // e.g. credentials saved: re-request ids that have no data

    scan();
    let pending: ReturnType<typeof setTimeout> | null = null;
    new MutationObserver(() => {
      if (pending) return;
      pending = setTimeout(() => { pending = null; scan(); }, 200);
    }).observe(document.body, { childList: true, subtree: true });
  },
});

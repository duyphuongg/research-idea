import { Batcher } from '@/lib/batcher';
import { findCards } from '@/lib/etsy-dom';
import { send } from '@/lib/messages';
import { loadSettings, onSettingsChanged } from '@/lib/settings';
import type { ListingsResponse } from '@/lib/types';
import { mountShadow } from './shadow';
import { StatsBar } from './StatsBar';
import { store } from './store';

const DONE = 'data-radar-done';

export default defineContentScript({
  matches: ['https://www.etsy.com/*'],
  runAt: 'document_idle',
  async main() {
    const settings = await loadSettings();
    store.setSettings(settings);
    onSettingsChanged((s) => store.setSettings(s));
    if (!settings.enabled) return;

    const batcher = new Batcher(async (ids) => {
      const res = await send<ListingsResponse>({ type: 'listings', ids });
      if (!res.ok) {
        store.setError(res.error);
        batcher.forget(ids); // retry on the next scan
        return;
      }
      store.setError(null);
      store.setQuotaLow(res.data.quota_low);
      store.setStaleAt(res.stale ? res.cachedAt ?? null : null);
      store.setMany(res.data.listings);
    });

    const scan = () => {
      if (!store.settings.showCards) return;
      const cards = findCards(document).filter((c) => !c.el.hasAttribute(DONE));
      for (const c of cards) {
        c.el.setAttribute(DONE, '');
        const host = document.createElement('div');
        c.mount.appendChild(host);
        mountShadow(host, <StatsBar id={c.id} card={c.el} />);
      }
      batcher.add(cards.map((c) => c.id));
    };

    scan();
    let pending: ReturnType<typeof setTimeout> | null = null;
    new MutationObserver(() => {
      if (pending) return;
      pending = setTimeout(() => { pending = null; scan(); }, 200);
    }).observe(document.body, { childList: true, subtree: true });
  },
});

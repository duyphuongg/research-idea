import { useSyncExternalStore } from 'react';
import { DEFAULT_SETTINGS } from '@/lib/settings';
import type { ApiError, ListingStats, Settings } from '@/lib/types';

const listings = new Map<string, ListingStats>();
const subs = new Set<() => void>();
let version = 0;
const emit = () => { version++; subs.forEach((cb) => cb()); };

export const store = {
  error: null as ApiError | null,
  quotaLow: false,
  staleAt: null as number | null,
  settings: DEFAULT_SETTINGS as Settings,
  panelListingId: null as string | null,
  get: (id: string) => listings.get(id),
  setMany(list: ListingStats[]) { for (const l of list) listings.set(l.listing_id, l); emit(); },
  setError(e: ApiError | null) { store.error = e; emit(); },
  setQuotaLow(v: boolean) { store.quotaLow = v; emit(); },
  setStaleAt(v: number | null) { store.staleAt = v; emit(); },
  setSettings(s: Settings) { store.settings = s; emit(); },
  openPanel(id: string | null) { store.panelListingId = id; emit(); },
  patch(id: string, p: Partial<ListingStats>) { const l = listings.get(id); if (l) { listings.set(id, { ...l, ...p }); emit(); } },
  subscribe(cb: () => void) { subs.add(cb); return () => { subs.delete(cb); }; },
};

export function useStore<T>(select: () => T): T {
  useSyncExternalStore(store.subscribe, () => version);
  return select();
}

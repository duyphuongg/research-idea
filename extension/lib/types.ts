export interface ShopStats {
  id: number | null;
  name: string | null;
  sold_count: number | null;
  sold_per_day_7d: number | null;
  tracked: boolean;
}

export interface ListingStats {
  listing_id: string;
  title: string | null;
  price: number | null;
  currency: string | null;
  views: number | null;
  favorites: number | null;
  age_days: number | null;
  views_per_day: number | null;
  d1_views: number | null;
  d7_views: number | null;
  d1_favorites: number | null;
  d7_favorites: number | null;
  tags: string[];
  shop: ShopStats | null;
  tracked: boolean;
  source: 'db' | 'cache' | 'live' | null;
  updated_at: string | null;
}

export interface ListingsResponse { listings: ListingStats[]; quota_low: boolean; live_error: string | null }
export interface HistoryPoint { date: string; views: number | null; favorites: number | null }
export interface ShopDetail {
  id: number;
  name: string;
  url: string | null;
  sold_count: number | null;
  sold_per_day_7d: number | null;
  tracked: boolean;
  source: 'db' | 'live';
  history: { date: string; sold_count: number | null }[];
  quota_low: boolean;
}
export interface TrackedItem { listing_id: string; title: string; image_url: string | null; added_at: string }
export interface StatusResponse { ok: boolean; remaining_today: number | null; quota_low: boolean }

export type Metric = 'views_per_day' | 'favorites' | 'age_days' | 'd7_views' | 'd7_favorites' | 'shop_sold_per_day_7d';
export interface Condition { metric: Metric; op: '>' | '<'; value: number }
export interface RuleSet { id: string; name: string; color: string; enabled: boolean; conditions: Condition[] }

/** Radar connection. Lives in storage.local, which only trusted extension contexts can reach. */
export interface Conn {
  radarUrl: string;
  user: string;
  password: string;
}

/** Display options. Live in storage.sync so the content script can read them without ever seeing the password. */
export interface DisplaySettings {
  radarUrl: string; // mirror of conn.radarUrl (not secret), only used for links to Radar
  enabled: boolean;
  showCards: boolean;
  showPanel: boolean;
  panelOpen: boolean;
  rules: RuleSet[];
  connRev: number; // bumped when the connection is saved, so open Etsy tabs retry cards that had no data
}

export type Settings = Conn & DisplaySettings;

export interface ApiError { kind: 'auth' | 'offline' | 'quota' | 'scope' | 'error'; message: string }
export type Result<T> = { ok: true; data: T; stale?: boolean; cachedAt?: number } | { ok: false; error: ApiError };

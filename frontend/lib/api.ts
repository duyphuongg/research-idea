// Same origin by default: Next.js proxies /api/* to the backend (see next.config.ts),
// so the UI works from any device that can reach port 3000.
export const API_BASE = process.env.NEXT_PUBLIC_API_BASE ?? "";

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

export type ProductType = "tshirt" | "sweatshirt" | "hoodie";
export type ProductSort = "velocity" | "reviews" | "price" | "newest";

export type Product = {
  id: number;
  source: string;
  title: string;
  url: string;
  image_url: string | null;
  shop_name: string | null;
  price: number | null;
  currency: string | null;
  product_type: ProductType;
  listed_at: string | null;
  reviews: number | null;
  favorites: number | null;
  rating: number | null;
  views: number | null;
  shop_sold_count: number | null;
  velocity_metric: "reviews" | "views" | "favorites" | null;
  delta_7d: number | null;
  velocity: number | null;
  hot: boolean;
  keywords: string[];
  licensed: boolean | null;
  spark: number[];
};

export type ProductPage = { total: number; items: Product[] };

export type ProductQuery = {
  source?: string;
  type?: ProductType;
  keyword_id?: number;
  sort?: ProductSort;
  limit?: number;
  offset?: number;
  hide_licensed?: boolean;
  max_age?: number;
};

export type SignalStatus = "super_breakout" | "steady_grower" | "graduated" | "calibrating" | "normal" | "gone";
export type SignalSort = "speed" | "new_hot" | "heating" | "delta_saves" | "momentum" | "dsr" | "delta_views" | "newest";
export type SignalTag = { tag: string; keyword_id: number | null };
export type SignalItem = {
  product_id: number;
  title: string;
  url: string;
  image_url: string | null;
  shop_name: string | null;
  shop_sold_count: number | null;
  price: number | null;
  currency: string | null;
  product_type: string;
  listed_at: string | null;
  age_days: number | null;
  views: number | null;
  saves: number | null;
  delta_views: number | null;
  delta_saves: number | null;
  dsr: number | null;
  status: SignalStatus;
  discovery_query: string;
  tags: SignalTag[];
  spark: number[];
  momentum: number | null;
  spike: boolean;
  /** red/yellow when the title names a brand, character… — a label only, nothing is hidden. */
  ip_level: IpLevel;
  ip_terms: string[];
  /** Start of the current breakout/steady run. */
  hot_since: string | null;
  /** Saves/day over the last 3 days minus the 3 days before. */
  heating: number | null;
};
export type SignalPage = {
  updated_on: string | null;
  counts: Record<string, number>;
  total: number;
  items: SignalItem[];
  /** Days in the last week with no scan. */
  missing_days: string[];
};
export type HotTag = { tag: string; hot_listings: number };
export type TagSet = { id: number; name: string; tags: string[]; updated_at: string };
export type SignalQuery = {
  status?: "signals" | "all" | SignalStatus;
  max_age?: number;
  keyword?: string;
  product_type?: "tshirt" | "sweatshirt" | "hoodie";
  occasion?: string;
  min_price?: number;
  max_price?: number;
  min_speed?: number;
  min_dsr?: number;
  shop?: string;
  hide_ip?: boolean;
  per_shop?: number;
  sort?: SignalSort;
  limit?: number;
  offset?: number;
};

export type Seed = { id: number; keyword: string; active: boolean; created_at: string; keyword_id: number };

export type ConnectorStatus = { name: string; kind: string; configured: boolean; enabled: boolean };

export type AppSettings = { scan_hour_utc: number; connectors: ConnectorStatus[] };

export type ScanStatus = "running" | "ok" | "partial" | "failed";

export type ScanRun = {
  id: number;
  source: string;
  status: ScanStatus;
  started_at: string;
  finished_at: string | null;
  records: number;
  error: string | null;
};

export type SourceHealth = ConnectorStatus & {
  last_status: ScanStatus | null;
  last_finished_at: string | null;
  last_error: string | null;
};

export type TrendItem = {
  keyword_id: number;
  keyword: string;
  origin: "seed" | "discovered";
  is_pod_relevant: boolean;
  is_seed: boolean;
  is_new: boolean;
  score: number;
  demand: number | null;
  momentum: number | null;
  competition: number | null;
  growth: number | null;
  sources: string[];
  sources_rising: number;
  sparkline: number[];
  /** Latest Etsy total listing count for "<keyword> shirt" (null when unknown). */
  listing_count?: number | null;
  competition_level?: CompetitionLevel | null;
  /** 0–100: demand + momentum discounted by competition (null without competition data). */
  opportunity?: number | null;
  /** Lower-ranked keywords with the same idea, folded into this row (when grouped). */
  variants?: string[];
};

export type TrendPage = { date: string | null; items: TrendItem[] };

export type TrendSort = "score" | "opportunity";
export type PinterestStage = "emerging" | "rising" | "peak" | "cooling" | "stable";
export type PinterestTerm = {
  keyword_id: number;
  keyword: string;
  is_pod_relevant: boolean;
  /** Change ratios as Pinterest gives them (0.2 = +20%; 100.01 = Pinterest's cap). */
  wow: number | null;
  mom: number | null;
  yoy: number | null;
  stage: PinterestStage | null;
};
export type PinterestPage = { date: string | null; week_end: string | null; items: PinterestTerm[] };
export type PinterestQuery = { stage?: PinterestStage; fit_only?: boolean; sort?: "mom" | "yoy"; limit?: number };

export type TrendQuery = {
  source?: string;
  origin?: "seed" | "discovered";
  pod_only?: boolean;
  /** Fold keywords with the same idea into one row and drop generic-only ones (API default: true). */
  group?: boolean;
  sort?: TrendSort;
  limit?: number;
};

export type CompetitionLevel = "low" | "medium" | "high";

export type NichePrice = {
  /** A product type, or "all" for the row over every type. */
  product_type: ProductType | "all";
  count: number;
  p25: number | null;
  median: number | null;
  p75: number | null;
  breakout_median: number | null;
};
export type IpLevel = "red" | "yellow" | "green";
export type IpHit = { term: string; category: string; level: IpLevel };
export type IpCheckResult = { text: string; level: IpLevel; hits: IpHit[] };
export type IpCheckResponse = { uspto_url: string; results: IpCheckResult[] };

export type NicheTag = {
  tag: string;
  listings: number;
  breakouts: number;
  share: number;
  lift: number;
  rising: boolean;
  /** Absent on an older backend. */
  ip_level?: IpLevel;
};
export type NicheReport = {
  keyword: string;
  keyword_id: number | null;
  product_type: ProductType | null;
  listings: number;
  breakouts: number;
  competition: {
    date: string | null;
    counts: Partial<Record<ProductType, number | null>>;
    level: CompetitionLevel | null;
  };
  prices: NichePrice[];
  tags: NicheTag[];
  generated: {
    tags: string[];
    title_phrases: string[];
    /** Generated items dropped for a red IP hit (absent on an older backend). */
    removed?: { tag: string; term: string }[];
    /** IP level of each kept generated tag (absent on an older backend). */
    ip?: Record<string, IpLevel>;
  };
};

export type WorkKind = "keyword" | "product";
export type WorkStatusValue = "idea" | "designing" | "listed" | "skipped";
export type WorkItem = {
  subject_kind: WorkKind;
  subject_id: number;
  status: WorkStatusValue;
  note: string | null;
  updated_at: string;
  title: string;
  image_url: string | null;
  link: string | null;
  external_url: string | null;
};

export type SignalSeries = { source: string; metric: string; points: { date: string; value: number }[] };

export type RelatedKeyword = {
  keyword_id: number;
  keyword: string;
  relation: "child" | "parent";
  source: string;
  score: number | null;
  is_pod_relevant: boolean;
};

export type TrendDetail = {
  keyword_id: number;
  keyword: string;
  origin: "seed" | "discovered";
  is_pod_relevant: boolean;
  is_seed: boolean;
  trend: TrendItem | null;
  signals: SignalSeries[];
  related: RelatedKeyword[];
};

export type CalendarIdea = { keyword: string; keyword_id: number | null; score: number | null; is_seed: boolean };
export type CalendarMatch = { keyword_id: number; keyword: string; score: number };
export type CalendarPhase = "upcoming" | "design" | "launch" | "push" | "cutoff" | "peak" | "after";
export type CalendarEvent = {
  key: string;
  name: string;
  type: "holiday" | "occasion" | "awareness" | "sale";
  start: string;
  end: string;
  days_until: number;
  phase: CalendarPhase;
  phase_label: string;
  advice: string;
  note: string;
  design_start: string;
  launch_by: string;
  push_from: string;
  ship_by: string | null;
  order_by: string | null;
  theme_words: string[];
  seed_ideas: CalendarIdea[];
  radar_matches: CalendarMatch[];
  topic_matches: { key: string; score: number; listings: number; rank: number }[];
  /** The event to prepare next; only for events at their peak, past the order cutoff, or done. */
  next_up: CalendarNextUp | null;
  hot_listings: number;
  hot_combos: { tag: string; listings: number }[];
};
export type CalendarOccasion = { key: string; name: string; start: string };
export type CalendarNextUp = { key: string; name: string; start: string; days_until: number; phase: CalendarPhase; phase_label: string };
export type CalendarPage = { today: string; fulfillment_days: number; events: CalendarEvent[] };

export type AlertKind = "niche" | "listing" | "hot_product" | "shop" | "topic" | "shopify";
export type AlertItem = {
  id: number;
  /** A known AlertKind, or a kind this UI does not know (shown with a fallback icon). */
  kind: AlertKind | (string & {});
  level: number;
  title: string;
  reason: string;
  image_url: string | null;
  link: string;
  external_url: string | null;
  watch_keyword: string | null;
  scan_date: string;
  created_at: string;
  read: boolean;
};
export type AlertPage = { unread: number; items: AlertItem[] };
export type TelegramStatus = { configured: boolean; enabled: boolean; app_url: string | null };
export type WatchItem = {
  seed_id: number;
  keyword: string;
  keyword_id: number | null;
  score: number | null;
  growth: number | null;
  children_total: number;
  children: { keyword_id: number; keyword: string; score: number }[];
  listings: { super_breakout: number; steady_grower: number };
  thumbnails: { product_id: number; image_url: string | null; title: string; url: string; status: SignalStatus }[];
  alerts_7d: number;
};
export type WatchPage = { date: string | null; items: WatchItem[] };

/** A change over an actual span of `days` (may be shorter than the window while history builds up). */
export type ShopDelta = { value: number; days: number };
export type Shop = {
  id: number;
  name: string;
  url: string | null;
  icon_url: string | null;
  opened_year: number | null;
  listing_count: number | null;
  sold_count: number | null;
  sales_7d: ShopDelta | null;
  sales_30d: ShopDelta | null;
  favorers_7d: ShopDelta | null;
  sales_per_listing: number | null;
  review_average: number | null;
  review_count: number | null;
  watched: boolean;
  last_seen: string;
  pace: number | null;
  median_price: number | null;
  revenue_7d: number | null;
  listings_7d: ShopDelta | null;
  spark: number[];
};
export type ShopPage = { total: number; latest_date: string | null; items: Shop[] };
export type ShopPoint = { date: string; sold_count: number | null; favorers: number | null };
export type ShopDetail = Shop & { series: ShopPoint[]; products: Product[] };
export type ShopSort =
  | "sales_7d"
  | "sales_30d"
  | "sold_count"
  | "sales_per_listing"
  | "opened_at"
  | "listing_count"
  | "review_average"
  | "last_seen"
  | "pace"
  | "revenue_7d"
  | "listings_7d";
export type ShopListings = "lt200" | "200_1000" | "gt1000";
export type ShopOpened = "2026" | "2025plus" | "2024plus" | "before2024";
export type ShopQuery = {
  q?: string;
  min_sales?: number;
  listings?: ShopListings;
  min_spl?: number;
  opened?: ShopOpened;
  min_rating?: number;
  watched?: boolean;
  sort?: ShopSort;
  order?: "desc" | "asc";
  limit?: number;
  offset?: number;
};

export type TopicSort = "score" | "growth" | "new";
export type Topic = {
  key: string;
  rank: number;
  aliases: string[];
  listings: number;
  shops: number;
  rising: number;
  gain_7d: number;
  prev_gain_7d: number | null;
  growth: number | null;
  score: number;
  ip_level: IpLevel;
  new: boolean;
  series: { date: string; score: number }[];
  products: { id: number; title: string; url: string; image_url: string | null }[];
};
export type TopicPage = { date: string | null; total: number; items: Topic[] };
export type TagVerdict = "good" | "weak" | "replace";
export type TagScore = {
  tag: string;
  listings: number;
  hot_listings: number;
  lift: number;
  too_long: boolean;
  duplicate_of: string | null;
  ip_level: IpLevel;
  verdict: TagVerdict;
  reason: string;
};
export type TagScoreResult = {
  score: number;
  listings_total: number;
  tags: TagScore[];
  suggestions: { tag: string; hot_listings: number; listings: number }[];
};
export type TagResearch = {
  tag: string;
  keyword_id: number | null;
  ip_level: IpLevel;
  listings: number;
  hot_listings: number;
  lift: number | null;
  together: { tag: string; listings: number; hot_listings: number; ip_level: IpLevel }[];
  title_phrases: string[];
  /** Up to 3 ready-made Etsy titles (≤ 140 characters). */
  titles: string[];
  /** New saves per scan day over the last 30 days, across every listing with the tag. */
  trend: { date: string; new_saves: number; listings: number }[];
  hot: {
    id: number;
    title: string;
    url: string;
    image_url: string | null;
    price: number | null;
    currency: string | null;
    status: SignalStatus;
    age_days: number | null;
    speed: number | null;
  }[];
};
export type TopicStage = "new" | "rising" | "confirmed" | "cooling";
export type TopicMember = {
  id: number;
  title: string;
  url: string;
  image_url: string | null;
  price: number | null;
  currency: string | null;
  shop_id: number | null;
  shop_name: string | null;
  saves: number | null;
  /** Saves/day the signal status is judged on. */
  speed: number | null;
  status: SignalStatus | null;
  age_days: number | null;
  /** Joined the niche since the previous stored day. */
  new: boolean;
};
export type TopicDetail = Omit<Topic, "new" | "series" | "products"> & {
  date: string;
  stage: TopicStage;
  first_seen: string;
  days_present: number;
  series: { date: string; score: number; rank: number; listings: number }[];
  members: TopicMember[];
  /** null: no complete previous day to compare with. */
  joined: number | null;
  left: TopicMember[] | null;
  left_count: number | null;
  top_shops: { shop_id: number | null; name: string; listings: number }[];
  related_tags: { tag: string; listings: number }[];
};
export type TopicQuery = { sort?: TopicSort; new_only?: boolean; hide_ip?: boolean };

export type Competitor = {
  domain: string;
  name: string;
  url: string;
  added_at: string;
  last_checked_at: string | null;
  last_status: "ok" | "failed" | null;
  last_error: string | null;
  product_count: number | null;
  new_count: number;
};
export type CompetitorProduct = {
  product_id: number;
  title: string;
  url: string;
  image_url: string | null;
  price: number | null;
  product_type: string | null;
  tags: string[];
  published_at: string | null;
  first_seen_on: string;
  new: boolean;
  ip_level: IpLevel;
};
export type CompetitorProductPage = { store: Competitor; total: number; items: CompetitorProduct[] };


async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) },
    cache: "no-store",
  });
  if (!res.ok) {
    const body = await res.text();
    throw new ApiError(res.status, body || res.statusText);
  }
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

function toQuery(params: Record<string, string | number | undefined>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== "") search.set(key, String(value));
  }
  const text = search.toString();
  return text ? `?${text}` : "";
}

export const api = {
  listProducts: (q: ProductQuery = {}) => request<ProductPage>(
      `/api/products${toQuery({ ...q, hide_licensed: q.hide_licensed ? "true" : undefined })}`,
    ),
  listSignals: (q: SignalQuery = {}) =>
    request<SignalPage>(`/api/signals${toQuery({ ...q, hide_ip: q.hide_ip ? "true" : undefined })}`),
  listCompetitors: () => request<Competitor[]>("/api/competitors"),
  addCompetitor: (url: string) =>
    request<Competitor>("/api/competitors", { method: "POST", body: JSON.stringify({ url }) }),
  removeCompetitor: (domain: string) =>
    request<void>(`/api/competitors/${encodeURIComponent(domain)}`, { method: "DELETE" }),
  competitorProducts: (domain: string, q: { new_only?: boolean; limit?: number; offset?: number } = {}) =>
    request<CompetitorProductPage>(
      `/api/competitors/${encodeURIComponent(domain)}/products${toQuery({
        new_only: q.new_only ? "true" : undefined,
        limit: q.limit,
        offset: q.offset,
      })}`,
    ),
  listTopics: (q: TopicQuery = {}) =>
    request<TopicPage>(
      `/api/topics${toQuery({
        sort: q.sort,
        new_only: q.new_only ? "true" : undefined,
        hide_ip: q.hide_ip ? "true" : undefined,
      })}`,
    ),
  hotTags: (limit = 15) => request<HotTag[]>(`/api/signals/hot-tags${toQuery({ limit })}`),
  listTagSets: () => request<TagSet[]>("/api/tools/tag-sets"),
  saveTagSet: (body: { name: string; tags: string[] }, id?: number) =>
    request<TagSet>(id ? `/api/tools/tag-sets/${id}` : "/api/tools/tag-sets", {
      method: id ? "PUT" : "POST",
      body: JSON.stringify(body),
    }),
  deleteTagSet: (id: number) => request<void>(`/api/tools/tag-sets/${id}`, { method: "DELETE" }),
  scoreTags: (tags: string[]) =>
    request<TagScoreResult>("/api/tools/tag-score", { method: "POST", body: JSON.stringify({ tags }) }),
  researchTag: (tag: string) => request<TagResearch>(`/api/tools/tag${toQuery({ tag })}`),
  getTopic: (key: string) => request<TopicDetail>(`/api/topics/${encodeURIComponent(key)}`),
  listTrends: (q: TrendQuery = {}) =>
    request<TrendPage>(
      `/api/trends${toQuery({
        ...q,
        pod_only: q.pod_only === undefined ? undefined : String(q.pod_only),
        group: q.group === undefined ? undefined : String(q.group),
      })}`,
    ),
  listPinterest: (q: PinterestQuery = {}) =>
    request<PinterestPage>(
      `/api/trends/pinterest${toQuery({ ...q, fit_only: q.fit_only === undefined ? undefined : String(q.fit_only) })}`,
    ),
  getTrend: (id: number) => request<TrendDetail>(`/api/trends/${id}`),
  listSeeds: () => request<Seed[]>("/api/seeds"),
  addSeed: (keyword: string) =>
    request<Seed>("/api/seeds", { method: "POST", body: JSON.stringify({ keyword }) }),
  deleteSeed: (id: number) => request<void>(`/api/seeds/${id}`, { method: "DELETE" }),
  getSettings: () => request<AppSettings>("/api/settings"),
  updateSettings: (body: { scan_hour_utc?: number; connectors_enabled?: Record<string, boolean> }) =>
    request<AppSettings>("/api/settings", { method: "PUT", body: JSON.stringify(body) }),
  startScan: (sources?: string[]) =>
    request<{ sources: string[] }>("/api/scans", { method: "POST", body: JSON.stringify({ sources }) }),
  listScans: (limit = 20) => request<ScanRun[]>(`/api/scans${toQuery({ limit })}`),
  sourceHealth: () => request<SourceHealth[]>("/api/health/sources"),
  listAlerts: (limit = 100) => request<AlertPage>(`/api/alerts${toQuery({ limit })}`),
  unreadAlerts: () => request<{ unread: number }>("/api/alerts/unread-count"),
  markAlertsRead: () => request<{ unread: number }>("/api/alerts/read", { method: "POST" }),
  telegramStatus: () => request<TelegramStatus>("/api/alerts/telegram"),
  testTelegram: () => request<{ ok: boolean }>("/api/alerts/test", { method: "POST" }),
  getWatchlist: () => request<WatchPage>("/api/watchlist"),
  listShops: (q: ShopQuery = {}) =>
    request<ShopPage>(`/api/shops${toQuery({ ...q, watched: q.watched === undefined ? undefined : String(q.watched) })}`),
  getShop: (id: number) => request<ShopDetail>(`/api/shops/${id}`),
  watchShop: (id: number) => request<Shop>(`/api/shops/${id}/watch`, { method: "POST" }),
  unwatchShop: (id: number) => request<Shop>(`/api/shops/${id}/watch`, { method: "DELETE" }),
  getNiche: (keyword: string, productType?: ProductType) =>
    request<NicheReport>(`/api/niche${toQuery({ keyword, product_type: productType })}`),
  listWork: (status?: WorkStatusValue) => request<WorkItem[]>(`/api/work${toQuery({ status })}`),
  setWork: (kind: WorkKind, id: number, body: { status: WorkStatusValue; note: string | null }) =>
    request<WorkItem>(`/api/work/${kind}/${id}`, { method: "PUT", body: JSON.stringify(body) }),
  deleteWork: (kind: WorkKind, id: number) => request<void>(`/api/work/${kind}/${id}`, { method: "DELETE" }),
  getCalendar: (days = 120) => request<CalendarPage>(`/api/calendar${toQuery({ days })}`),
  listOccasions: () => request<CalendarOccasion[]>("/api/calendar/occasions"),
  checkIp: (texts: string[]) =>
    request<IpCheckResponse>("/api/ip/check", { method: "POST", body: JSON.stringify({ texts }) }),
};

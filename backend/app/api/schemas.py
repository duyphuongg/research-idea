from datetime import date, datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator


class ProductOut(BaseModel):
    id: int
    source: str
    title: str
    url: str
    image_url: str | None
    shop_name: str | None
    price: float | None
    currency: str | None
    product_type: str
    listed_at: datetime | None
    reviews: int | None
    favorites: int | None
    rating: float | None
    views: int | None
    shop_sold_count: int | None
    velocity_metric: str | None
    delta_7d: float | None
    velocity: float | None
    hot: bool
    keywords: list[str]
    licensed: bool | None = None
    spark: list[int] = []  # velocity metric per snapshot date, last 14 days, oldest first


class ProductPage(BaseModel):
    total: int
    items: list[ProductOut]


class SeedIn(BaseModel):
    keyword: str = Field(max_length=200)

    @field_validator("keyword")
    @classmethod
    def not_blank(cls, value: str) -> str:
        if not value.strip():
            raise ValueError("keyword must not be blank")
        return value


class SeedOut(BaseModel):
    id: int
    keyword: str
    active: bool
    created_at: datetime
    keyword_id: int


class ConnectorStatusOut(BaseModel):
    name: str
    kind: str
    configured: bool
    enabled: bool


class SettingsOut(BaseModel):
    scan_hour_utc: int
    connectors: list[ConnectorStatusOut]


class SettingsIn(BaseModel):
    scan_hour_utc: int | None = Field(None, ge=0, le=23)
    connectors_enabled: dict[str, bool] | None = None


class ScanIn(BaseModel):
    sources: list[str] | None = None


class ScanStarted(BaseModel):
    sources: list[str]


class ScanRunOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    source: str
    status: str
    started_at: datetime
    finished_at: datetime | None
    records: int
    error: str | None


class SourceHealthOut(ConnectorStatusOut):
    last_status: str | None
    last_finished_at: datetime | None
    last_error: str | None


class TrendOut(BaseModel):
    keyword_id: int
    keyword: str
    origin: str
    is_pod_relevant: bool
    is_seed: bool
    is_new: bool
    score: float
    demand: float | None
    momentum: float | None
    competition: float | None
    growth: float | None
    sources: list[str]
    sources_rising: int
    sparkline: list[float]
    listing_count: int | None = None  # Etsy results for "<kw> shirt"
    competition_level: Literal["low", "medium", "high"] | None = None
    opportunity: float | None = None
    variants: list[str] = []  # lower-ranked keywords with the same idea, folded into this one (group=true)


class TrendPage(BaseModel):
    date: date | None
    items: list[TrendOut]


class PinterestTermOut(BaseModel):
    keyword_id: int
    keyword: str
    is_pod_relevant: bool
    wow: float | None  # change ratios as Pinterest gives them (0.2 = +20%)
    mom: float | None
    yoy: float | None
    stage: Literal["emerging", "rising", "peak", "cooling", "stable"] | None


class PinterestPage(BaseModel):
    date: date | None  # scan date of the rows shown
    week_end: date | None  # last day of Pinterest's data week
    items: list[PinterestTermOut]


class SignalPoint(BaseModel):
    date: date
    value: float


class SignalSeries(BaseModel):
    source: str
    metric: str
    points: list[SignalPoint]


class RelatedKeywordOut(BaseModel):
    keyword_id: int
    keyword: str
    relation: Literal["child", "parent"]
    source: str
    score: float | None
    is_pod_relevant: bool


class TrendDetail(BaseModel):
    keyword_id: int
    keyword: str
    origin: str
    is_pod_relevant: bool
    is_seed: bool
    trend: TrendOut | None
    signals: list[SignalSeries]
    related: list[RelatedKeywordOut]


class CalendarIdea(BaseModel):
    keyword: str
    keyword_id: int | None
    score: float | None
    is_seed: bool


class CalendarMatch(BaseModel):
    keyword_id: int
    keyword: str
    score: float


class CalendarTopic(BaseModel):
    key: str
    score: float
    listings: int
    rank: int


class CalendarOccasion(BaseModel):
    key: str
    name: str
    start: date


class CalendarCombo(BaseModel):
    tag: str  # tag without generic words ("cat", "nurse")
    listings: int  # selling listings of the event that use it


class CalendarNextUp(BaseModel):
    key: str
    name: str
    start: date
    days_until: int
    phase: str
    phase_label: str


class CalendarEventOut(BaseModel):
    key: str
    name: str
    type: str
    start: date
    end: date
    days_until: int
    phase: str
    phase_label: str
    advice: str
    note: str
    design_start: date
    launch_by: date
    push_from: date
    ship_by: date | None
    order_by: date | None
    theme_words: list[str]
    seed_ideas: list[CalendarIdea]
    radar_matches: list[CalendarMatch]
    topic_matches: list[CalendarTopic] = []  # Ngách mới nổi whose key/aliases contain a theme word
    next_up: CalendarNextUp | None = None  # the event to prepare next, for events at their peak or done
    hot_listings: int = 0  # selling listings (rising or proven) whose tags name the event
    hot_combos: list[CalendarCombo] = []  # what else those listings are about, most used first


class CalendarPage(BaseModel):
    today: date
    fulfillment_days: int
    events: list[CalendarEventOut]


class SignalTag(BaseModel):
    tag: str
    keyword_id: int | None


class SignalItem(BaseModel):
    product_id: int
    title: str
    url: str
    image_url: str | None
    shop_name: str | None
    shop_sold_count: int | None
    price: float | None
    currency: str | None
    product_type: str
    listed_at: datetime | None
    age_days: int | None
    views: int | None
    saves: int | None
    delta_views: float | None
    delta_saves: float | None
    dsr: float | None
    status: str
    discovery_query: str
    tags: list[SignalTag]
    spark: list[int] = []  # saves per snapshot date, last 14 days, oldest first
    momentum: float | None = None  # spike-penalised saves/day over 7 days
    spike: bool = False  # most of the recent saves came in one day
    ip_level: str = "green"  # red/yellow when the title names a brand, character… (label only, never hidden)
    ip_terms: list[str] = []
    hot_since: date | None = None  # start of the current breakout/steady run
    heating: float | None = None  # saves/day last 3 days − the 3 days before


class SignalPage(BaseModel):
    updated_on: date | None
    counts: dict[str, int]
    total: int
    items: list[SignalItem]
    missing_days: list[date] = []  # days in the last week with no scan: per-day numbers around them are rougher


class HotTag(BaseModel):
    tag: str
    hot_listings: int


class AlertOut(BaseModel):
    id: int
    kind: str
    level: int
    title: str
    reason: str
    image_url: str | None
    link: str
    external_url: str | None
    watch_keyword: str | None
    scan_date: date
    created_at: datetime
    read: bool


class AlertPage(BaseModel):
    unread: int
    items: list[AlertOut]


class UnreadCount(BaseModel):
    unread: int


class TelegramStatus(BaseModel):
    configured: bool
    enabled: bool = True  # alerts.yaml telegram_enabled: false pauses automatic messages
    app_url: str | None


class WatchChild(BaseModel):
    keyword_id: int
    keyword: str
    score: float


class WatchThumb(BaseModel):
    product_id: int
    image_url: str | None
    title: str
    url: str
    status: str


class WatchItem(BaseModel):
    seed_id: int
    keyword: str
    keyword_id: int | None
    score: float | None
    growth: float | None
    children_total: int
    children: list[WatchChild]
    listings: dict[str, int]
    thumbnails: list[WatchThumb]
    alerts_7d: int


class WatchPage(BaseModel):
    date: date | None
    items: list[WatchItem]


class DeltaOut(BaseModel):
    value: int
    days: int


class ShopOut(BaseModel):
    id: int
    name: str
    url: str | None
    icon_url: str | None
    opened_year: int | None
    listing_count: int | None
    sold_count: int | None
    sales_7d: DeltaOut | None
    sales_30d: DeltaOut | None
    favorers_7d: DeltaOut | None
    sales_per_listing: float | None
    review_average: float | None
    review_count: int | None
    watched: bool
    last_seen: date
    pace: float | None = None  # 7-day sales / previous week's (both per 7 days)
    median_price: float | None = None
    revenue_7d: float | None = None  # sales_7d × median price (estimate)
    listings_7d: DeltaOut | None = None  # listings added (net) over 7 days
    spark: list[int] = []  # sold_count per snapshot date, last 30 days, oldest first


class ShopPage(BaseModel):
    total: int
    latest_date: date | None
    items: list[ShopOut]


class ShopPoint(BaseModel):
    date: date
    sold_count: int | None
    favorers: int | None


class ShopDetail(ShopOut):
    series: list[ShopPoint]
    products: list[ProductOut]


WorkStatus = Literal["idea", "designing", "listed", "skipped"]


class WorkIn(BaseModel):
    status: WorkStatus
    note: str | None = Field(default=None, max_length=500)

    @field_validator("note")
    @classmethod
    def _strip(cls, v: str | None) -> str | None:
        return (v.strip() or None) if v is not None else None


class WorkOut(BaseModel):
    subject_kind: Literal["keyword", "product"]
    subject_id: int
    status: WorkStatus
    note: str | None
    updated_at: datetime
    title: str
    image_url: str | None
    link: str | None
    external_url: str | None


class NicheCompetition(BaseModel):
    date: date | None
    counts: dict[str, int]
    level: Literal["low", "medium", "high"] | None


class NichePrice(BaseModel):
    product_type: str
    count: int
    p25: float
    median: float
    p75: float
    breakout_median: float | None


class NicheTag(BaseModel):
    tag: str
    listings: int
    breakouts: int
    share: float
    lift: float
    rising: bool
    ip_level: Literal["red", "yellow", "green"] = "green"


class NicheGenerated(BaseModel):
    tags: list[str]
    title_phrases: list[str]
    removed: list["NicheRemovedTag"] = []
    ip: dict[str, Literal["red", "yellow", "green"]] = {}


class NicheReport(BaseModel):
    keyword: str
    keyword_id: int | None
    product_type: str | None
    listings: int
    breakouts: int
    competition: NicheCompetition
    prices: list[NichePrice]
    tags: list[NicheTag]
    generated: NicheGenerated


IpLevel = Literal["red", "yellow", "green"]


class IpHit(BaseModel):
    term: str
    category: str
    level: IpLevel


class IpCheckIn(BaseModel):
    texts: list[str] = Field(max_length=50)


class IpCheckResult(BaseModel):
    text: str
    level: IpLevel
    hits: list[IpHit]


class IpCheckOut(BaseModel):
    uspto_url: str
    results: list[IpCheckResult]


class NicheRemovedTag(BaseModel):
    tag: str
    term: str


class TopicPoint(BaseModel):
    date: date
    score: float


class TopicProduct(BaseModel):
    id: int
    title: str
    url: str
    image_url: str | None


class TopicOut(BaseModel):
    key: str
    rank: int
    aliases: list[str]
    listings: int
    shops: int
    rising: int
    gain_7d: float
    prev_gain_7d: float | None
    growth: float | None
    score: float
    ip_level: str
    new: bool
    series: list[TopicPoint]
    products: list[TopicProduct]


class TopicMember(BaseModel):
    id: int
    title: str
    url: str
    image_url: str | None
    price: float | None
    currency: str | None
    shop_id: int | None
    shop_name: str | None
    saves: int | None
    speed: float | None  # saves/day the signal status is judged on
    status: str | None
    age_days: int | None
    new: bool  # joined the niche since the previous stored day


class TopicDayPoint(BaseModel):
    date: date
    score: float
    rank: int
    listings: int


class TopicShop(BaseModel):
    shop_id: int | None
    name: str
    listings: int


class TopicTag(BaseModel):
    tag: str
    listings: int


class TopicDetail(BaseModel):
    key: str
    date: date
    rank: int
    aliases: list[str]
    listings: int
    shops: int
    rising: int
    gain_7d: float
    prev_gain_7d: float | None
    growth: float | None
    score: float
    ip_level: str
    stage: Literal["new", "rising", "confirmed", "cooling"]
    first_seen: date
    days_present: int
    series: list[TopicDayPoint]
    members: list[TopicMember]
    joined: int | None  # None: no complete previous day to compare with
    left: list[TopicMember] | None
    left_count: int | None
    top_shops: list[TopicShop]
    related_tags: list[TopicTag]


class TopicPage(BaseModel):
    date: date | None
    total: int
    items: list[TopicOut]


class CompetitorOut(BaseModel):
    domain: str
    name: str
    url: str
    added_at: datetime
    last_checked_at: datetime | None
    last_status: str | None
    last_error: str | None
    product_count: int | None
    new_count: int  # products first seen after the baseline, within the "new" window


class CompetitorProductOut(BaseModel):
    product_id: int
    title: str
    url: str
    image_url: str | None
    price: float | None
    product_type: str | None
    tags: list[str]
    published_at: datetime | None
    first_seen_on: date
    new: bool
    ip_level: str


class CompetitorProductPage(BaseModel):
    store: CompetitorOut
    total: int
    items: list[CompetitorProductOut]


class ExtShopOut(BaseModel):
    id: int | None
    name: str | None
    sold_count: int | None
    sold_per_day_7d: float | None
    tracked: bool


class ExtListingOut(BaseModel):
    listing_id: str
    title: str | None
    price: float | None
    currency: str | None
    views: int | None
    favorites: int | None
    age_days: int | None
    views_per_day: float | None
    d1_views: int | None
    d7_views: int | None
    d1_favorites: int | None
    d7_favorites: int | None
    tags: list[str]
    shop: ExtShopOut | None
    tracked: bool
    source: str | None
    updated_at: datetime | None


class ExtListingsOut(BaseModel):
    listings: list[ExtListingOut]
    quota_low: bool
    live_error: str | None


class ExtHistoryPoint(BaseModel):
    date: date
    views: int | None
    favorites: int | None


class ExtStatusOut(BaseModel):
    ok: bool
    remaining_today: int | None
    quota_low: bool


class ExtTrackedOut(BaseModel):
    listing_id: str
    title: str
    image_url: str | None
    added_at: datetime


class ExtShopPoint(BaseModel):
    date: date
    sold_count: int | None


class ExtShopDetailOut(BaseModel):
    id: int
    name: str
    url: str | None
    sold_count: int | None
    sold_per_day_7d: float | None
    tracked: bool
    source: str  # db | live
    history: list[ExtShopPoint]
    quota_low: bool

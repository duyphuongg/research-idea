"""Etsy Listing Signals: config, per-listing growth metrics and classification (pure)."""

from dataclasses import dataclass, field
from datetime import date, timedelta

from app.analysis.momentum import MomentumConfig, steady_rate
from app.analysis.velocity import SnapshotPoint
from app.config_files import load_dataclass, load_yaml

SIGNAL_STATUSES = ("super_breakout", "steady_grower", "graduated", "calibrating", "normal", "gone")
BREAKOUT_STATUSES = ("super_breakout", "steady_grower")


@dataclass(frozen=True)
class Thresholds:
    breakout_max_age: int = 14
    breakout_min_saves_per_day: float = 5.0
    breakout_min_dsr: float = 0.05
    graduated_min_age: int = 30
    graduated_min_saves: int = 30
    graduated_min_saves_per_day: float = 1.0
    steady_min_saves_per_day: float = 2.0
    steady_min_dsr: float = 0.03
    steady_any_dsr_saves_per_day: float = 5.0  # this fast counts as steady whatever the save rate (big traffic)
    dsr_min_delta_views: int = 10


@dataclass(frozen=True)
class SignalsConfig:
    queries: tuple[str, ...]
    seed_query_suffix: str = "shirt"
    pages_per_query: int = 3
    max_age_days: int = 30
    track_days: int = 45
    hot_track_days: int = 120  # listings still selling (a signal or graduated) are refreshed up to this age
    max_tracked: int = 50000
    shop_discovery_top: int = 600  # also read new listings of this many top shops (+ watched shops) per scan
    shop_discovery_per_shop: int = 60  # newest originally-created listings taken from each shop
    # 0 = every discovery shop each scan; else only this many top sellers each scan, the rest on alternate scans
    shop_discovery_every_scan: int = 0
    new_shop_search_pages: int = 0  # relevance-search pages per query used to meet unknown shops (0 = off)
    new_shops_per_scan: int = 100  # unknown shops registered and read per scan
    new_shop_retry_days: int = 30  # a shop found not to be a US shop is not fetched again for this many days
    cold_after_days: int = 7  # older listings are only refreshed while they get at least …
    cold_min_saves_per_day: float = 0.3  # … this many saves per day of age (signals are always kept)
    quota_reserve: int = 800  # stop shop discovery when Etsy's remaining daily requests fall below this
    concurrency: int = 4  # Etsy requests in flight at once (the client's rate limiter still caps requests/second)
    # Red IP terms that only name the blank shirt: "hide IP risk" keeps these listings (drop the word, keep the design)
    ip_hide_ignore: tuple[str, ...] = ("comfort colors", "gildan", "bella canvas")
    min_tag_listings: int = 2
    max_tags: int = 50
    thresholds: Thresholds = field(default_factory=Thresholds)
    momentum: MomentumConfig = field(default_factory=MomentumConfig)


@dataclass(frozen=True)
class ListingMetrics:
    age_days: int | None
    views: int | None
    saves: int | None
    delta_views: float | None
    delta_saves: float | None
    dsr: float | None
    momentum: float | None = None  # spike-penalised saves/day (None while history is short)
    top_share: float | None = None  # largest single-day share of the saves gained in the window
    spike: bool = False

    @property
    def saves_per_day(self) -> float | None:
        """Saves/day the classification uses: the penalised rate once known, else the 1-day change."""
        return self.momentum if self.momentum is not None else self.delta_saves


def load_signals_config() -> SignalsConfig:
    data = load_yaml("listing_signals.yaml")
    return load_dataclass(
        SignalsConfig, data, "listing_signals.yaml",
        queries=tuple(str(q) for q in data.get("queries") or ()),
        thresholds=load_dataclass(Thresholds, data.get("thresholds"), "listing_signals.yaml thresholds"),
        momentum=load_dataclass(MomentumConfig, data.get("momentum"), "listing_signals.yaml momentum"),
    )


def _delta(pairs: list[tuple[date, int]]) -> float | None:
    """Per-day change between the latest value and the most recent one >= 1 day earlier."""
    if not pairs:
        return None
    latest_d, latest_v = pairs[-1]
    base = [p for p in pairs[:-1] if p[0] <= latest_d - timedelta(days=1)]
    if not base:
        return None
    return (latest_v - base[-1][1]) / (latest_d - base[-1][0]).days


def compute_metrics(
    points: list[SnapshotPoint],
    listed_on: date | None,
    today: date,
    min_dsr_views: int = Thresholds().dsr_min_delta_views,
    momentum_cfg: MomentumConfig = MomentumConfig(),
) -> ListingMetrics:
    """Per-listing growth metrics.

    Each metric picks its own latest/base points (ignoring None values): base is the most
    recent point at least one day before that metric's latest. DSR uses a common pair where
    both views and favorites are present: the latest and the oldest within the momentum window. If several points share a date, the later one in
    input order wins as "latest" (the pipeline passes one snapshot per day).
    """
    ordered = sorted(points, key=lambda p: p.date)  # stable: input order kept within a date
    age = (today - listed_on).days if listed_on else None
    views = [(p.date, p.views) for p in ordered if p.views is not None]
    saves = [(p.date, p.favorites) for p in ordered if p.favorites is not None]
    both = [(p.date, p.views, p.favorites) for p in ordered if p.views is not None and p.favorites is not None]
    dsr = None
    if both:
        # Over the momentum window, not one day: Etsy refreshes views only every day or two, so a 1-day
        # pair often shows 0 new views and no DSR at all.
        latest = both[-1]
        oldest = latest[0] - timedelta(days=momentum_cfg.window_days)
        base = [p for p in both[:-1] if oldest <= p[0] <= latest[0] - timedelta(days=1)]
        if base:
            total_views = latest[1] - base[0][1]
            if total_views >= min_dsr_views:
                dsr = (latest[2] - base[0][2]) / total_views
    steady = steady_rate(saves, momentum_cfg)
    return ListingMetrics(
        age,
        views[-1][1] if views else None,
        saves[-1][1] if saves else None,
        _delta(views),
        _delta(saves),
        dsr,
        momentum=steady.momentum if steady else None,
        top_share=steady.top_share if steady else None,
        spike=steady.spike if steady else False,
    )


def _dsr_ok(dsr: float | None, minimum: float) -> bool:
    """DSR only vetoes when measured: Etsy refreshes views every 1-2 days, so a newly found listing often has
    none yet, and saves/day alone must not leave a fast seller labelled "normal"."""
    return dsr is None or dsr >= minimum


def classify(m: ListingMetrics, t: Thresholds) -> str:
    """Status from saves/day: the spike-penalised rate once known, so one lucky day does not qualify."""
    rate = m.saves_per_day
    if rate is None:
        return "calibrating"
    age = m.age_days if m.age_days is not None else 0
    if (
        age <= t.breakout_max_age
        and rate >= t.breakout_min_saves_per_day
        and _dsr_ok(m.dsr, t.breakout_min_dsr)
    ):
        return "super_breakout"
    if (
        age > t.graduated_min_age
        and (m.saves or 0) >= t.graduated_min_saves
        and rate >= t.graduated_min_saves_per_day
    ):
        return "graduated"
    if rate >= t.steady_any_dsr_saves_per_day or (
        rate >= t.steady_min_saves_per_day and _dsr_ok(m.dsr, t.steady_min_dsr)
    ):
        return "steady_grower"
    return "normal"


HOT_RUN = ("super_breakout", "steady_grower")
HEAT_DAYS = 3


def _value_on_or_before(points: list[tuple[date, int]], day: date) -> tuple[date, int] | None:
    before = [p for p in points if p[0] <= day]
    return before[-1] if before else None


def heating(saves: list[tuple[date, int]], heat_days: int = HEAT_DAYS) -> float | None:
    """Saves/day over the last `heat_days` minus saves/day over the `heat_days` before ("Đang nóng lên").

    Uses the newest point at or before each boundary; None unless both spans cover at least one day.
    """
    ordered = sorted(saves)
    if len(ordered) < 3:
        return None
    end = ordered[-1]
    mid = _value_on_or_before(ordered[:-1], end[0] - timedelta(days=heat_days))
    if mid is None:
        return None
    start = _value_on_or_before(ordered, mid[0] - timedelta(days=heat_days))
    if start is None or start[0] >= mid[0]:
        return None
    recent = (end[1] - mid[1]) / (end[0] - mid[0]).days
    before = (mid[1] - start[1]) / (mid[0] - start[0]).days
    return round(recent - before, 2)


def hot_since(previous: date | None, status: str, today: date) -> date | None:
    """Start of the current breakout/steady run: kept while it lasts, set on entry, cleared on exit."""
    if status not in HOT_RUN:
        return None
    return previous or today

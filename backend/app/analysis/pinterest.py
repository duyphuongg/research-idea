"""Pinterest Trends settings and the lifecycle stage of a term (pure)."""

from dataclasses import dataclass
from typing import Literal

from app.config_files import load_dataclass, load_yaml

Stage = Literal["emerging", "rising", "peak", "cooling", "stable"]


@dataclass(frozen=True)
class PinterestConfig:
    enabled: bool = True
    presets: tuple[int, ...] = (1, 2, 3, 4)  # trends.pinterest.com list presets, 100 terms each
    lookup_limit: int = 300  # our keywords looked up per scan (20 per request)
    emerging_yoy: float = 10.0  # year-on-year ratio from which a term counts as new
    rising_mom: float = 0.2  # month-on-month ratio from which a term is rising (or at its peak)


def load_pinterest_config() -> PinterestConfig:
    data = load_yaml("pinterest.yaml")
    extra = {"presets": tuple(int(p) for p in data["presets"])} if data.get("presets") else {}
    return load_dataclass(PinterestConfig, data, "pinterest.yaml", **extra)


def pinterest_stage(wow: float | None, mom: float | None, yoy: float | None, cfg: PinterestConfig) -> Stage | None:
    """Ratios as Pinterest gives them (0.2 = +20%). None when nothing is known."""
    if yoy is not None and yoy >= cfg.emerging_yoy:
        return "emerging"
    if mom is None:
        return None
    if mom < 0:
        return "cooling"
    if mom >= cfg.rising_mom:
        return "peak" if wow is not None and wow < 0 else "rising"
    return "stable"

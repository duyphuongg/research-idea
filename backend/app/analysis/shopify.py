"""Đối thủ Shopify: config and pure parsing of public products.json items."""

import re
from dataclasses import dataclass, fields
from datetime import datetime, timezone
from typing import Any
from urllib.parse import urlparse

from app.config_files import load_yaml

_DOMAIN = re.compile(r"^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$")


@dataclass(frozen=True)
class ShopifyConfig:
    max_pages: int = 4
    request_interval: float = 1.5
    new_days: int = 7
    alert_min_new: int = 3


def load_shopify_config() -> ShopifyConfig:
    data = load_yaml("shopify.yaml")
    kwargs = {}
    for f in fields(ShopifyConfig):
        if f.name in data:
            kwargs[f.name] = int(data[f.name]) if f.type in (int, "int") else float(data[f.name])
    return ShopifyConfig(**kwargs)


def normalize_domain(text: str) -> str | None:
    """'https://Shop.Example.com/collections/x' → 'shop.example.com'; None when it is not a host name."""
    text = text.strip().lower()
    if not text:
        return None
    host = urlparse(text if "://" in text else f"https://{text}").hostname or ""
    return host if _DOMAIN.match(host) else None


def _price(raw: dict[str, Any]) -> float | None:
    prices = []
    for v in raw.get("variants") or []:
        try:
            prices.append(float(v.get("price")))
        except (TypeError, ValueError):
            continue
    return min(prices) if prices else None


def _published(raw: dict[str, Any]) -> datetime | None:
    text = raw.get("published_at") or raw.get("created_at")
    if not text:
        return None
    try:
        return datetime.fromisoformat(text).astimezone(timezone.utc).replace(tzinfo=None)
    except ValueError:
        return None


def parse_product(raw: dict[str, Any], domain: str) -> dict[str, Any] | None:
    """The fields we keep from one products.json item; None for an item without id/handle/title."""
    if not raw.get("id") or not raw.get("handle") or not raw.get("title"):
        return None
    tags = raw.get("tags") or []
    if isinstance(tags, str):
        tags = [t.strip() for t in tags.split(",") if t.strip()]
    images = raw.get("images") or []
    return {
        "product_id": int(raw["id"]),
        "handle": str(raw["handle"])[:300],
        "title": str(raw["title"])[:500],
        "product_type": (str(raw.get("product_type") or "")[:200]) or None,
        "tags": [str(t)[:100] for t in tags][:50],
        "price": _price(raw),
        "image_url": images[0].get("src") if images and isinstance(images[0], dict) else None,
        "url": f"https://{domain}/products/{raw['handle']}",
        "published_at": _published(raw),
    }

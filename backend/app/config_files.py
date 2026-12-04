import logging
from collections.abc import Mapping
from dataclasses import fields
from pathlib import Path
from typing import Any, TypeVar, get_type_hints

import yaml

CONFIG_DIR = Path(__file__).resolve().parents[1] / "config"

logger = logging.getLogger(__name__)

T = TypeVar("T")

_cache: dict[str, tuple[float, dict[str, Any]]] = {}


def load_yaml(name: str) -> dict[str, Any]:
    """Read backend/config/<name>; missing or empty file → {}.

    Cached per file and re-read whenever the file's mtime changes, so edits apply
    without restarting the backend.
    """
    path = CONFIG_DIR / name
    try:
        mtime = path.stat().st_mtime
    except FileNotFoundError:
        logger.warning("config file %s not found, using defaults", path)
        _cache.pop(name, None)
        return {}
    cached = _cache.get(name)
    if cached is not None and cached[0] == mtime:
        return cached[1]
    data = yaml.safe_load(path.read_text(encoding="utf-8")) or {}
    _cache[name] = (mtime, data)
    return data


_FALSY = {"false", "no", "off", "0", ""}


def _coerce(kind: Any, value: Any) -> Any:
    if kind is bool:
        # YAML already gives booleans; a quoted "false" must not become True
        return value.strip().lower() not in _FALSY if isinstance(value, str) else bool(value)
    if kind is int:
        if isinstance(value, bool):
            raise ValueError("expected a number, got true/false")
        return int(value)
    if kind is float:
        if isinstance(value, bool):
            raise ValueError("expected a number, got true/false")
        return float(value)
    if kind is str:
        return str(value)
    return value


def load_dataclass(cls: type[T], raw: Mapping[str, Any] | None, source: str = "config", **extra: Any) -> T:
    """Build dataclass `cls` from a YAML mapping, coercing each value to its field's type.

    Unknown keys are ignored; a value that can't be coerced is logged and its default kept.
    `extra` sets fields that need their own parsing (lists, nested sections).
    """
    hints = get_type_hints(cls)
    kwargs: dict[str, Any] = {}
    for f in fields(cls):  # type: ignore[arg-type]
        if f.name in extra or f.name not in (raw or {}):
            continue
        try:
            kwargs[f.name] = _coerce(hints.get(f.name), raw[f.name])  # type: ignore[index]
        except (TypeError, ValueError):
            logger.warning("%s: %s=%r is not valid, using the default", source, f.name, raw[f.name])  # type: ignore[index]
    return cls(**kwargs, **extra)

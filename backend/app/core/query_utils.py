from datetime import date, datetime, timedelta, timezone
import re

from app.db.base import utcnow

DHAKA_TZ = timezone(timedelta(hours=6))
_SLUG_NON_ALNUM_RE = re.compile(r"[^a-z0-9]+", re.ASCII)


def today_dhaka() -> date:
    return datetime.now(DHAKA_TZ).date()


def escape_like(value: str) -> str:
    return value.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")


def slugify_area(name: str) -> str:
    return _SLUG_NON_ALNUM_RE.sub("-", name.strip().lower()).strip("-")


def total_pages(total: int, page_size: int) -> int:
    if total <= 0:
        return 0
    return (total + page_size - 1) // page_size


__all__ = [
    "DHAKA_TZ",
    "escape_like",
    "slugify_area",
    "today_dhaka",
    "total_pages",
    "utcnow",
]

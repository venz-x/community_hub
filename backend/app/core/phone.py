from __future__ import annotations

import re
from typing import TYPE_CHECKING
from urllib.parse import quote

from app.core.constants import DEFAULT_CURRENCY_SYMBOL, PayUnit

if TYPE_CHECKING:
    from app.schemas.common import ContactLinks

_STRIP_CHARS_RE = re.compile(r"[\s\-()]+")
_BD_LOCAL_RE = re.compile(r"^01[3-9][0-9]{8}$", re.ASCII)
_BD_COUNTRY_CODE_RE = re.compile(r"^8801[3-9][0-9]{8}$", re.ASCII)
_BD_E164_RE = re.compile(r"^\+8801[3-9][0-9]{8}$", re.ASCII)

INVALID_BD_PHONE_MESSAGE = "Enter a valid Bangladesh mobile number (e.g., 017XXXXXXXX)."


def normalize_bd_phone(raw: str) -> str:
    if not isinstance(raw, str):
        raise ValueError(INVALID_BD_PHONE_MESSAGE)

    cleaned = _STRIP_CHARS_RE.sub("", raw.strip())
    if _BD_LOCAL_RE.fullmatch(cleaned):
        return f"+88{cleaned}"
    if _BD_COUNTRY_CODE_RE.fullmatch(cleaned):
        return f"+{cleaned}"
    if _BD_E164_RE.fullmatch(cleaned):
        return cleaned

    raise ValueError(INVALID_BD_PHONE_MESSAGE)


def build_contact_links(
    normalized_phone: str,
    message: str | None = None,
) -> ContactLinks:
    from app.schemas.common import ContactLinks

    tel = f"tel:{normalized_phone}"
    wa_digits = normalized_phone.lstrip("+")

    if message:
        encoded = quote(message, safe="")
        sms = f"sms:{normalized_phone}?body={encoded}"
        whatsapp = f"https://wa.me/{wa_digits}?text={encoded}"
    else:
        sms = f"sms:{normalized_phone}"
        whatsapp = f"https://wa.me/{wa_digits}"

    return ContactLinks(tel=tel, sms=sms, whatsapp=whatsapp)


def format_bdt(amount: int, pay_unit: PayUnit) -> str:
    return f"{DEFAULT_CURRENCY_SYMBOL} {amount:,} / {pay_unit.value}"

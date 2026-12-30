import pytest

from app.core.constants import PayUnit
from app.core.phone import build_contact_links, format_bdt, normalize_bd_phone
from app.core.query_utils import escape_like, slugify_area


@pytest.mark.parametrize(
    ("raw", "expected"),
    [
        ("01712345678", "+8801712345678"),
        ("  01712-345 678  ", "+8801712345678"),
        ("(019) 1234-5678", "+8801912345678"),
        ("8801812345678", "+8801812345678"),
        ("+8801312345678", "+8801312345678"),
        ("+880-16 1234-5678", "+8801612345678"),
    ],
)
def test_normalize_bd_phone_valid_inputs(raw: str, expected: str) -> None:
    assert normalize_bd_phone(raw) == expected


@pytest.mark.parametrize(
    "raw",
    [
        "01012345678",
        "01112345678",
        "01212345678",
        "02-9876543",
        "0171234567",
        "017123456789",
        "01712abc678",
        "",
        "   ",
        "+14155552671",
        "০১৭১২৩৪৫৬৭৮",
        "+88017১২৩৪৫৬৭৮",
        "017١٢٣٤٥٦٧٨",
    ],
)
def test_normalize_bd_phone_rejects_invalid_and_unicode_digit_inputs(raw: str) -> None:
    with pytest.raises(ValueError, match="Bangladesh mobile number"):
        normalize_bd_phone(raw)


def test_build_contact_links_with_and_without_message() -> None:
    plain = build_contact_links("+8801712345678")
    assert plain.tel == "tel:+8801712345678"
    assert plain.sms == "sms:+8801712345678"
    assert plain.whatsapp == "https://wa.me/8801712345678"

    with_msg = build_contact_links("+8801712345678", "Hello from Dhaka & Mirpur!")
    assert with_msg.tel == "tel:+8801712345678"
    assert with_msg.sms == "sms:+8801712345678?body=Hello%20from%20Dhaka%20%26%20Mirpur%21"
    assert (
        with_msg.whatsapp
        == "https://wa.me/8801712345678?text=Hello%20from%20Dhaka%20%26%20Mirpur%21"
    )


def test_format_bdt_formats_all_pay_units() -> None:
    assert format_bdt(800, PayUnit.DAY) == "৳ 800 / day"
    assert format_bdt(1500, PayUnit.FIXED) == "৳ 1,500 / fixed"
    assert format_bdt(250, PayUnit.HOUR) == "৳ 250 / hour"
    assert format_bdt(12500, PayUnit.FIXED) == "৳ 12,500 / fixed"


def test_escape_like_and_slugify_area() -> None:
    assert escape_like(r"100%_test\val") == r"100\%\_test\\val"
    assert slugify_area("  Tejgaon Industrial Area  ") == "tejgaon-industrial-area"
    assert slugify_area("Sher-e-Bangla Nagar") == "sher-e-bangla-nagar"

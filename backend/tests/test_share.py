from datetime import timedelta
from uuid import uuid4

from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.constants import JobPostStatus, PayUnit, UserRole
from app.core.query_utils import utcnow
from app.models.area import Area
from app.models.job_post import JobPost
from tests.conftest import make_user


async def test_share_job_preview_og_tags_xss_escaping_privacy_and_headers(
    client: AsyncClient,
    db_session: AsyncSession,
) -> None:
    mirpur = await db_session.scalar(select(Area).where(Area.slug == "mirpur"))
    assert mirpur is not None
    author = await make_user(
        db_session,
        role=UserRole.USER,
        name="Share Author",
        email="private-share-author@gmail.com",
        sub="private-share-sub-999",
    )

    xss_job = JobPost(
        title='Need painter\n<script>alert("xss")</script> & "helper"',
        description="Line one\r\nLine two with <b>bold</b> & 'quotes' for flat painting.",
        category="Painting",
        area_id=mirpur.id,
        landmark="Near Mirpur 10\nCircle",
        pay_amount=1500,
        pay_unit=PayUnit.FIXED,
        is_negotiable=True,
        contact_phone="+8801788889999",
        show_phone_publicly=True,
        status=JobPostStatus.OPEN,
        author_id=author.id,
    )
    filled_job = JobPost(
        title="Filled plumbing job",
        description="Already filled plumbing work in Mirpur.",
        category="Plumbing",
        area_id=mirpur.id,
        pay_amount=600,
        pay_unit=PayUnit.FIXED,
        contact_phone="+8801788880001",
        show_phone_publicly=True,
        status=JobPostStatus.FILLED,
        author_id=author.id,
    )
    expired_job = JobPost(
        title="Expired cleaning job",
        description="Past expiry cleaning work in Mirpur.",
        category="Cleaning",
        area_id=mirpur.id,
        pay_amount=800,
        pay_unit=PayUnit.DAY,
        contact_phone="+8801788880002",
        show_phone_publicly=True,
        status=JobPostStatus.OPEN,
        expires_at=utcnow() - timedelta(hours=1),
        author_id=author.id,
    )
    removed_job = JobPost(
        title="Secret removed title",
        description="Should never be shown on share preview.",
        category="Cleaning",
        area_id=mirpur.id,
        pay_amount=800,
        pay_unit=PayUnit.DAY,
        contact_phone="+8801788880003",
        show_phone_publicly=True,
        status=JobPostStatus.REMOVED,
        author_id=author.id,
    )
    db_session.add_all([xss_job, filled_job, expired_job, removed_job])
    await db_session.commit()

    # 1. Open job with XSS payload & spoofed Host header
    resp = await client.get(
        f"/s/jobs/{xss_job.id}",
        headers={"Host": "evil.attacker.example"},
    )
    assert resp.status_code == 200
    assert resp.headers["content-type"].startswith("text/html")
    assert "default-src 'none'" in resp.headers["content-security-policy"]
    assert "frame-ancestors 'none'" in resp.headers["content-security-policy"]
    assert resp.headers["x-content-type-options"] == "nosniff"
    assert resp.headers["referrer-policy"] == "no-referrer"
    assert resp.headers["cache-control"] == "no-cache, max-age=60"

    body = resp.text
    frontend_base = settings.FRONTEND_URL.rstrip("/")
    assert f'content="{frontend_base}/s/jobs/{xss_job.id}"' in body
    assert f'content="0;url={frontend_base}/jobs/{xss_job.id}"' in body
    assert "evil.attacker.example" not in body
    assert 'property="og:type" content="article"' in body
    assert 'property="og:site_name" content="KajKhoj Dhaka"' in body
    assert 'name="twitter:card" content="summary"' in body
    assert "og:image" not in body
    assert "<script" not in body.lower()
    assert "&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt;" in body
    assert "Negotiable" in body
    # Zero phone/email/google_sub leakage even with show_phone_publicly=True
    assert "+8801788889999" not in body
    assert "01788889999" not in body
    assert "private-share-author@gmail.com" not in body
    assert "private-share-sub-999" not in body

    # 2. Filled & Expired prefixes
    filled_resp = await client.get(f"/s/jobs/{filled_job.id}")
    assert filled_resp.status_code == 200
    assert "[Filled] Filled plumbing job" in filled_resp.text

    expired_resp = await client.get(f"/s/jobs/{expired_job.id}")
    assert expired_resp.status_code == 200
    assert "[Expired] Expired cleaning job" in expired_resp.text

    # 3. Removed & Missing jobs -> 404 with noindex and zero leaked title
    for bad_id in (removed_job.id, uuid4()):
        bad_resp = await client.get(f"/s/jobs/{bad_id}")
        assert bad_resp.status_code == 404
        assert 'name="robots" content="noindex"' in bad_resp.text
        assert "Secret removed title" not in bad_resp.text
        assert "default-src 'none'" in bad_resp.headers["content-security-policy"]

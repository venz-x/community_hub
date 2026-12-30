import html
from uuid import UUID

from fastapi import APIRouter, Depends
from fastapi.responses import HTMLResponse
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import load_only

from app.api.routes.jobs import effective_job_status
from app.core.config import settings
from app.core.constants import JobPostStatus
from app.core.phone import format_bdt
from app.core.query_utils import utcnow
from app.db.session import get_db
from app.models.area import Area
from app.models.job_post import JobPost

router = APIRouter(tags=["share"])

_SECURITY_HEADERS = {
    "Content-Security-Policy": (
        "default-src 'none'; style-src 'unsafe-inline'; "
        "base-uri 'none'; frame-ancestors 'none'"
    ),
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer",
    "Cache-Control": "no-cache, max-age=60",
}


def _collapse_whitespace(value: str) -> str:
    return " ".join(value.split())


def _truncate_text(value: str, max_length: int) -> str:
    cleaned = _collapse_whitespace(value)
    if len(cleaned) <= max_length:
        return cleaned
    cutoff = cleaned[: max_length - 1].rsplit(" ", 1)[0]
    if len(cutoff) < max_length // 2:
        cutoff = cleaned[: max_length - 1]
    return f"{cutoff.rstrip(' ,.;:-')}…"


def _unavailable_html(frontend_base: str) -> str:
    escaped_base = html.escape(frontend_base, quote=True)
    return f"""<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <meta name="robots" content="noindex" />
  <title>Job post unavailable</title>
  <meta property="og:site_name" content="KajKhoj Dhaka" />
  <meta property="og:title" content="Job post unavailable" />
</head>
<body style="font-family:system-ui,sans-serif;max-width:36rem;margin:3rem auto;padding:0 1rem;color:#0f172a;">
  <h1>Job post unavailable</h1>
  <p>This job post is no longer available on KajKhoj Dhaka.</p>
  <p><a href="{escaped_base}">Browse open local jobs in Dhaka</a></p>
</body>
</html>
"""


@router.get("/s/jobs/{job_id}", response_class=HTMLResponse)
async def share_job_preview(
    job_id: UUID,
    db: AsyncSession = Depends(get_db),
) -> HTMLResponse:
    frontend_base = _collapse_whitespace(settings.FRONTEND_URL).rstrip("/")

    row = (
        await db.execute(
            select(JobPost, Area.name.label("area_name"))
            .options(
                load_only(
                    JobPost.id,
                    JobPost.title,
                    JobPost.description,
                    JobPost.category,
                    JobPost.landmark,
                    JobPost.pay_amount,
                    JobPost.pay_unit,
                    JobPost.is_negotiable,
                    JobPost.status,
                    JobPost.expires_at,
                )
            )
            .join(Area, JobPost.area_id == Area.id)
            .where(JobPost.id == job_id)
        )
    ).first()

    if row is None:
        return HTMLResponse(
            content=_unavailable_html(frontend_base),
            status_code=404,
            headers=_SECURITY_HEADERS,
        )

    job, area_name = row
    if job.status == JobPostStatus.REMOVED:
        return HTMLResponse(
            content=_unavailable_html(frontend_base),
            status_code=404,
            headers=_SECURITY_HEADERS,
        )

    eff_status = effective_job_status(job, utcnow())
    prefix = ""
    if eff_status == JobPostStatus.FILLED:
        prefix = "[Filled] "
    elif eff_status == JobPostStatus.EXPIRED:
        prefix = "[Expired] "

    pay_display = format_bdt(job.pay_amount, job.pay_unit)
    clean_title = _collapse_whitespace(job.title)
    og_title = _truncate_text(f"{prefix}{clean_title} — {pay_display}", 90)

    clean_area = _collapse_whitespace(area_name)
    location_part = clean_area
    if job.landmark:
        clean_landmark = _collapse_whitespace(job.landmark)
        if clean_landmark:
            location_part = f"{clean_area} ({clean_landmark})"

    pay_part = f"{pay_display} (Negotiable)" if job.is_negotiable else pay_display
    desc_snippet = _collapse_whitespace(job.description)
    raw_description = f"{location_part} · {job.category} · {pay_part} · {desc_snippet}"
    og_description = _truncate_text(raw_description, 160)

    redirect_url = f"{frontend_base}/jobs/{job.id}"
    og_url = f"{frontend_base}/s/jobs/{job.id}"

    escaped_title = html.escape(og_title, quote=True)
    escaped_desc = html.escape(og_description, quote=True)
    escaped_og_url = html.escape(og_url, quote=True)
    escaped_redirect_url = html.escape(redirect_url, quote=True)

    page_html = f"""<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>{escaped_title}</title>
  <meta property="og:type" content="article" />
  <meta property="og:site_name" content="KajKhoj Dhaka" />
  <meta property="og:url" content="{escaped_og_url}" />
  <meta property="og:title" content="{escaped_title}" />
  <meta property="og:description" content="{escaped_desc}" />
  <meta name="twitter:card" content="summary" />
  <meta name="twitter:title" content="{escaped_title}" />
  <meta name="twitter:description" content="{escaped_desc}" />
  <meta http-equiv="refresh" content="0;url={escaped_redirect_url}" />
</head>
<body style="font-family:system-ui,sans-serif;max-width:36rem;margin:3rem auto;padding:0 1rem;color:#0f172a;">
  <h1>{escaped_title}</h1>
  <p>{escaped_desc}</p>
  <p><a href="{escaped_redirect_url}">Open job post on KajKhoj Dhaka</a></p>
</body>
</html>
"""

    return HTMLResponse(
        content=page_html,
        status_code=200,
        headers=_SECURITY_HEADERS,
    )

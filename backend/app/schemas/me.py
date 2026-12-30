from datetime import datetime
from uuid import UUID

from pydantic import BaseModel

from app.core.constants import JobPostStatus, PayUnit
from app.schemas.area import AreaBrief
from app.schemas.common import ContactLinks


class MyReplyOut(BaseModel):
    id: UUID
    display_name: str
    phone: str
    contact_links: ContactLinks
    note: str | None
    agrees_to_pay: bool
    counter_amount: int | None
    created_at: datetime
    updated_at: datetime
    job_id: UUID
    job_title: str
    job_category: str
    job_area: AreaBrief
    job_pay_amount: int
    job_pay_unit: PayUnit
    job_pay_display: str
    job_is_negotiable: bool
    job_status: JobPostStatus


class MyReplyListResponse(BaseModel):
    items: list[MyReplyOut]
    total: int
    page: int
    page_size: int
    pages: int

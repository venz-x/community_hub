from enum import StrEnum

DEFAULT_CITY = "Dhaka"
DEFAULT_CURRENCY = "BDT"
DEFAULT_CURRENCY_SYMBOL = "৳"
DEFAULT_JOB_EXPIRY_DAYS = 7
SESSION_COOKIE_NAME = "kajkhoj_session"

WORK_CATEGORIES: list[str] = [
    "Construction",
    "Moving / Loading",
    "Cleaning",
    "Painting",
    "Plumbing",
    "Electrical",
    "Domestic Help",
    "Delivery / Errands",
    "Gardening",
    "Other",
]


class UserRole(StrEnum):
    USER = "user"
    MOD = "mod"
    ADMIN = "admin"


class WorkerHubStatus(StrEnum):
    ACTIVE = "active"
    INACTIVE = "inactive"


class PayUnit(StrEnum):
    HOUR = "hour"
    DAY = "day"
    FIXED = "fixed"


class JobPostStatus(StrEnum):
    OPEN = "open"
    FILLED = "filled"
    EXPIRED = "expired"
    REMOVED = "removed"


class ReportTargetType(StrEnum):
    JOB_POST = "job_post"
    WORKER_HUB = "worker_hub"
    JOB_REPLY = "job_reply"


class ReportStatus(StrEnum):
    OPEN = "open"
    RESOLVED = "resolved"
    DISMISSED = "dismissed"

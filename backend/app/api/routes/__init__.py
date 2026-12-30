from app.api.routes.admin import router as admin_router
from app.api.routes.areas import areas_router, categories_router
from app.api.routes.auth import router as auth_router
from app.api.routes.hubs import router as hubs_router
from app.api.routes.jobs import router as jobs_router
from app.api.routes.me import router as me_router
from app.api.routes.replies import router as replies_router
from app.api.routes.reports import router as reports_router
from app.api.routes.share import router as share_router

__all__ = [
    "admin_router",
    "areas_router",
    "auth_router",
    "categories_router",
    "hubs_router",
    "jobs_router",
    "me_router",
    "replies_router",
    "reports_router",
    "share_router",
]

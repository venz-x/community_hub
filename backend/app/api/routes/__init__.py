from app.api.routes.areas import areas_router, categories_router
from app.api.routes.auth import router as auth_router
from app.api.routes.hubs import router as hubs_router
from app.api.routes.jobs import router as jobs_router

__all__ = [
    "areas_router",
    "auth_router",
    "categories_router",
    "hubs_router",
    "jobs_router",
]

from contextlib import asynccontextmanager
import logging

from fastapi import Depends, FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.routes import (
    admin_router,
    areas_router,
    auth_router,
    categories_router,
    hubs_router,
    jobs_router,
    me_router,
    replies_router,
    reports_router,
    share_router,
)
from app.core.config import settings
from app.db.session import engine, get_db

logger = logging.getLogger(__name__)


@asynccontextmanager
async def lifespan(_app: FastAPI):
    yield
    await engine.dispose()


app = FastAPI(
    title="KajKhoj Dhaka API",
    version="0.1.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[settings.FRONTEND_URL],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth_router)
app.include_router(categories_router)
app.include_router(areas_router)
app.include_router(hubs_router)
app.include_router(jobs_router)
app.include_router(replies_router)
app.include_router(me_router)
app.include_router(reports_router)
app.include_router(admin_router)
app.include_router(share_router)


@app.get("/api/health")
async def health_check(db: AsyncSession = Depends(get_db)):
    try:
        await db.execute(text("SELECT 1"))
    except Exception:
        logger.warning("Database health check failed")
        return JSONResponse(
            status_code=503,
            content={
                "status": "error",
                "database": "error",
                "env": settings.ENV,
            },
        )

    return {
        "status": "ok",
        "database": "connected",
        "env": settings.ENV,
    }

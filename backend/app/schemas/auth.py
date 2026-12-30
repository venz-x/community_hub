from datetime import datetime
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field

from app.core.constants import UserRole


class GoogleAuthRequest(BaseModel):
    credential: str = Field(min_length=1)


class UserOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    email: str
    name: str
    avatar_url: str | None
    default_phone: str | None
    role: UserRole
    created_at: datetime


class LogoutResponse(BaseModel):
    ok: bool = True

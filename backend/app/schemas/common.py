from uuid import UUID

from pydantic import BaseModel


class ContactLinks(BaseModel):
    tel: str
    sms: str
    whatsapp: str


class ActionStatusResponse(BaseModel):
    ok: bool = True
    id: UUID
    status: str

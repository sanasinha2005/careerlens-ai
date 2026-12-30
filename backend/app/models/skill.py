from __future__ import annotations

from sqlalchemy import JSON, String
from sqlalchemy.orm import Mapped, mapped_column

from app.models.types import Base, PKType


class Skill(Base):
    __tablename__ = "skills"

    id: Mapped[int] = mapped_column(PKType, primary_key=True, autoincrement=True)
    canonical_name: Mapped[str] = mapped_column(String(120), unique=True, index=True, nullable=False)
    category: Mapped[str] = mapped_column(String(80), nullable=False, default="General")
    aliases_json: Mapped[list] = mapped_column(JSON, nullable=False, default=list)

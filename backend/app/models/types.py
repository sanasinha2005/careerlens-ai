from __future__ import annotations

from sqlalchemy import BigInteger, Integer
from sqlalchemy.orm import DeclarativeBase


class Base(DeclarativeBase):
    pass


# Use BIGINT in MySQL/Postgres and INTEGER in SQLite so autoincrement works seamlessly in tests.
PKType = BigInteger().with_variant(Integer, "sqlite")

__all__ = ["Base", "PKType"]

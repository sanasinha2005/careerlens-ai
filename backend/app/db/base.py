from app.models.types import Base


def import_all_models() -> None:
    # Importing app.models registers every ORM mapper on Base.metadata for Alembic.
    import app.models  # noqa: F401


__all__ = ["Base", "import_all_models"]

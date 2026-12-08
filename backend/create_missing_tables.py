"""Apply ORM schema + missing columns. Run as a script on deploy.

Prefer `alembic upgrade head` (016 catch-up calls the same helper).
"""
from app.database import engine
from app.schema_sync import MISSING_COLUMNS as _MISSING_COLUMNS, add_missing_columns, apply_schema


if __name__ == "__main__":
    rls_n = apply_schema(engine)
    if rls_n:
        print(f"Row-level security policies applied on {rls_n} tables.")
    print("All missing tables created.")

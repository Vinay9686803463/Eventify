"""Read-only diagnostic script for the configured database connection."""

from sqlalchemy import create_engine, text

from config import DATABASE_URL

engine = create_engine(
    DATABASE_URL,
    pool_pre_ping=True,
    connect_args={"connect_timeout": 10},
)

try:
    with engine.connect() as connection:
        database = connection.execute(text("SELECT current_database()")).scalar()

        version = connection.execute(text("SELECT version()")).scalar()

        print("Neon PostgreSQL connected successfully!")
        print(f"Database: {database}")
        print(f"Version: {version}")

finally:
    engine.dispose()

import os
from pathlib import Path
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine
from sqlalchemy.orm import DeclarativeBase

BASE_DIR = Path(__file__).resolve().parent.parent
DEFAULT_DB_PATH = BASE_DIR / "game_store.db"
DATABASE_URL = os.getenv("GAME_STORE_DB_URL", f"sqlite+aiosqlite:///{DEFAULT_DB_PATH}")

engine = create_async_engine(DATABASE_URL, echo=False, future=True)
AsyncSessionLocal = async_sessionmaker(engine, expire_on_commit=False, class_=AsyncSession)


class Base(DeclarativeBase):
    pass


async def init_db() -> None:
    from backend import models  # noqa: F401
    from backend.games.registry import GAME_REGISTRY

    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
        # Lightweight SQLite migration for existing DBs
        cols = await conn.exec_driver_sql("PRAGMA table_info(room_members)")
        col_names = {row[1] for row in cols.fetchall()}
        if "is_screen" not in col_names:
            await conn.exec_driver_sql(
                "ALTER TABLE room_members ADD COLUMN is_screen BOOLEAN NOT NULL DEFAULT 0"
            )

        p_cols = await conn.exec_driver_sql("PRAGMA table_info(players)")
        p_col_names = {row[1] for row in p_cols.fetchall()}
        if "avatar" not in p_col_names:
            await conn.exec_driver_sql(
                "ALTER TABLE players ADD COLUMN avatar VARCHAR(16) NOT NULL DEFAULT '🦊'"
            )

    # Ensure default rooms exist for each registered game
    async with AsyncSessionLocal() as session:
        from sqlalchemy import select
        from backend.models import Room

        for game_type in GAME_REGISTRY.keys():
            result = await session.execute(select(Room).where(Room.id == game_type))
            room = result.scalar_one_or_none()
            if room is None:
                session.add(Room(id=game_type, game_type=game_type))
        await session.commit()

import threading
from collections.abc import Iterator
from contextlib import contextmanager
from typing import Annotated

from fastapi import Depends
from sqlalchemy import Engine
from sqlalchemy.pool import StaticPool
from sqlmodel import Session, SQLModel, create_engine

from app.config import settings


def make_engine(url: str = settings.DATABASE_URL) -> Engine:
    """
    By default, every new connection to an in-memory SQLite db gets its own empty database. So, if I open a second connection,
    I would get a brand-new, empty db. StaticPool solves this by keeping exactly one connection and handing it to every request, This allows for "data persistence during runtime".
    """
    return create_engine(
        url,
        # ignores Python's built-in "this connection was made on another thread" error
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )


engine = make_engine()

"""
With StaticPool, we can only handle one transaction at a time. Otherwise, we run into contention.
I.e. if two POSTs for the same satellite read the same "previous" value, then both try and insert and each one's status would ignore the others.
# Fix: use a lock, so a request must hold it to use the db.
"""
# We need to hold the lock for the whole request, because every request shares this one connection.
DB_LOCK = threading.Lock()


def create_db_and_tables(engine: Engine) -> None:
    # SQLModel only knows a table exists once the class defining it has been imported.
    import app.models  # noqa: F401  registers the tables on SQLModel.metadata

    SQLModel.metadata.create_all(engine)


@contextmanager
def locked_session(engine: Engine) -> Iterator[Session]:
    with DB_LOCK, Session(engine) as session:
        yield session


def get_session() -> Iterator[Session]:
    with locked_session(engine) as session:
        yield session


SessionDep = Annotated[Session, Depends(get_session)]

import logging
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI

from app.db import create_db_and_tables, engine

logging.basicConfig(level=logging.INFO, format="%(levelname)s %(name)s: %(message)s")


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    # The database is in memory, so the schema is created fresh on every start.
    create_db_and_tables(engine)
    yield


app = FastAPI(title="Satellite Telemetry API", lifespan=lifespan)


@app.get("/health")
def health() -> dict[str, str]:
    """For the Docker healthcheck. Touches nothing."""
    return {"status": "ok"}

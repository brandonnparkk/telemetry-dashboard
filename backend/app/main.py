import logging
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.encoders import jsonable_encoder
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse

from app.config import settings
from app.db import create_db_and_tables, engine, locked_session
from app.routers import telemetry
from app.seed import seed

logging.basicConfig(level=logging.INFO, format="%(levelname)s %(name)s: %(message)s")


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    # The database is in memory, so the schema is created fresh on every start.
    create_db_and_tables(engine)
    if settings.SEED_DATA:
        with locked_session(engine) as session:
            count = seed(session)
        logging.getLogger(__name__).info("seeded %s telemetry readings", count)
    yield


app = FastAPI(title="Satellite Telemetry API", lifespan=lifespan)
app.include_router(telemetry.router)


@app.exception_handler(RequestValidationError)
async def validation_error(request: Request, exc: RequestValidationError) -> JSONResponse:
    # The default handler echoes each error's "input", and NaN/Infinity can't be
    # written as JSON (500). Drop "input"; loc and msg are what the form uses.
    errors = [{k: v for k, v in e.items() if k != "input"} for e in exc.errors()]
    return JSONResponse(status_code=422, content={"detail": jsonable_encoder(errors)})


@app.get("/health")
def health() -> dict[str, str]:
    """For the Docker healthcheck. Touches nothing."""
    return {"status": "ok"}

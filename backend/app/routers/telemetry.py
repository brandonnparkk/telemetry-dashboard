import uuid
from typing import Annotated

from fastapi import APIRouter, HTTPException, Query
from fastapi.exceptions import RequestValidationError

from app import repository, service
from app.db import SessionDep
from app.health import Health
from app.repository import SortField, SortOrder
from app.schemas import Evaluation, Measurements, TelemetryCreate, TelemetryPage, TelemetryRead

router = APIRouter(prefix="/telemetry", tags=["telemetry"])


@router.get("")
def list_telemetry(
    session: SessionDep,
    satellite_id: Annotated[str | None, Query(alias="satelliteId")] = None,
    status: Health | None = None,
    sort: SortField = "timestamp",
    order: SortOrder = "desc",
    limit: Annotated[int, Query(ge=1, le=500)] = 50,
    offset: Annotated[int, Query(ge=0)] = 0,
) -> TelemetryPage:
    rows, total = repository.list_readings(
        session,
        satellite_id=satellite_id,
        status=status,
        sort=sort,
        order=order,
        limit=limit,
        offset=offset,
    )
    return TelemetryPage(
        items=[TelemetryRead.model_validate(r) for r in rows],
        total=total,
        limit=limit,
        offset=offset,
    )


@router.post("", status_code=201)
def create_telemetry(body: TelemetryCreate, session: SessionDep) -> TelemetryRead:
    try:
        row = service.create_reading(session, body, claimed_status=body.status)
    except service.StatusMismatch as exc:
        # 422 in FastAPI's own error shape (R8).
        raise RequestValidationError(
            [
                {
                    "type": "status_mismatch",
                    "loc": ("body", "status"),
                    "msg": f"status must be '{exc.expected}' for these values.",
                    "input": body.status,
                }
            ]
        ) from exc
    except service.DuplicateReading as exc:
        raise HTTPException(
            409, "A reading for this satellite at this timestamp already exists."
        ) from exc
    return TelemetryRead.model_validate(row)


@router.post("/evaluate")
def evaluate_telemetry(body: Measurements, session: SessionDep) -> Evaluation:
    """
    Preview a reading's health without storing it (R9). The form calls this,
    so it can send a status that matches.
    """
    points, status = service.evaluate_reading(session, body)
    return Evaluation(status=status, point_health=points)


@router.get("/{reading_id}")
def get_telemetry(reading_id: uuid.UUID, session: SessionDep) -> TelemetryRead:
    row = repository.get_reading(session, reading_id)
    if row is None:
        raise HTTPException(404, "Telemetry reading is not found.")
    return TelemetryRead.model_validate(row)


@router.delete("/{reading_id}", status_code=204)
def delete_telemetry(reading_id: uuid.UUID, session: SessionDep) -> None:
    if not service.delete_reading(session, reading_id):
        raise HTTPException(404, "Telemetry reading is not found.")

import uuid
from datetime import datetime
from typing import Literal

from sqlmodel import Session, col, func, select

from app.models import Telemetry

SortField = Literal["timestamp", "altitude", "velocity"]  # A7
SortOrder = Literal["asc", "desc"]


def list_readings(
    session: Session,
    *,
    satellite_id: str | None,
    status: str | None,
    sort: SortField,
    order: SortOrder,
    limit: int,
    offset: int,
) -> tuple[list[Telemetry], int]:
    query = select(Telemetry)
    if satellite_id:
        query = query.where(Telemetry.satellite_id == satellite_id)  # Requires an exact match (R2)

    if status:
        query = query.where(Telemetry.status == status)

    # Count every match before paging, so the UI can show "51–100 of 120".
    total = session.exec(select(func.count()).select_from(query.subquery())).one()

    # id breaks ties, so pages are stable when two rows share a sort value (A6).
    sort_col, id_col = col(getattr(Telemetry, sort)), col(Telemetry.id)
    if order == "desc":
        query = query.order_by(sort_col.desc(), id_col.desc())
    else:
        query = query.order_by(sort_col.asc(), id_col.asc())

    items = session.exec(query.offset(offset).limit(limit)).all()
    return list(items), total


def previous_reading(session: Session, satellite_id: str, before: datetime) -> Telemetry | None:
    """The satellite's latest reading with an earlier timestamp.

    No id tie-breaker needed: (satellite_id, timestamp) is unique.
    """
    query = (
        select(Telemetry)
        .where(Telemetry.satellite_id == satellite_id, Telemetry.timestamp < before)
        .order_by(col(Telemetry.timestamp).desc())
        .limit(1)
    )
    return session.exec(query).first()


def get_reading(session: Session, reading_id: uuid.UUID) -> Telemetry | None:
    return session.get(Telemetry, reading_id)

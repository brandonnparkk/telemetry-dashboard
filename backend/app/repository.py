import uuid
from datetime import datetime
from typing import Any, Literal, get_args

from sqlmodel import Session, col, func, select

from app.models import Telemetry

# API sort names (camelCase) and the column each one sorts by. The router's
# Literal rejects any other name with 422, so a lookup here can't miss.
SortField = Literal[  # A7
    "timestamp",
    "altitude",
    "velocity",
    "batteryTemperature",
    "solarPanelOutput",
    "signalStrength",
    "contactWindow",
]
SORT_COLUMNS: dict[SortField, Any] = {
    "timestamp": Telemetry.timestamp,
    "altitude": Telemetry.altitude,
    "velocity": Telemetry.velocity,
    "batteryTemperature": Telemetry.battery_temperature,
    "solarPanelOutput": Telemetry.solar_panel_output,
    "signalStrength": Telemetry.signal_strength,
    "contactWindow": Telemetry.contact_window,
}
# Fails at import if the Literal and the dict drift apart.
assert set(get_args(SortField)) == SORT_COLUMNS.keys()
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
    sort_col, id_col = col(SORT_COLUMNS[sort]), col(Telemetry.id)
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

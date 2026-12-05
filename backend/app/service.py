"""
The write path (R3, R5-R9, R13): work out health, check the client's status, insert.
Callers must hold DB_LOCK
"""

import logging
import uuid
from datetime import UTC, datetime

from sqlalchemy.exc import IntegrityError
from sqlmodel import Session

from app import repository
from app.health import Health, evaluate
from app.models import Telemetry
from app.schemas import Measurements

logger = logging.getLogger(__name__)


class StatusMismatch(Exception):
    """The client's status doesn't match the one the server calculated (R8).

    Carries the expected status so the router can put it in the 422 message.
    """

    def __init__(self, expected: Health) -> None:
        super().__init__(f"expected status {expected!r}")
        self.expected = expected


class DuplicateReading(Exception):
    """This satellite already has a reading at this timestamp (R13)."""


def to_db_time(ts: datetime) -> datetime:
    """SQLite has no timezone type, so we store naive UTC."""
    return ts.astimezone(UTC).replace(tzinfo=None)


def evaluate_reading(session: Session, m: Measurements) -> tuple[dict[str, Health], Health]:
    # "Previous" means a strictly earlier timestamp. So, a double-submitted body evaluates
    # the same way twice and gets the 409 status code.
    prev = repository.previous_reading(session, m.satellite_id, to_db_time(m.timestamp))
    # camelCase keys match THRESHOLDS; the previous row's point health drives hysteresis (R6).
    return evaluate(m.model_dump(by_alias=True), prev.point_health if prev else None)


def create_reading(
    session: Session,
    m: Measurements,
    claimed_status: Health | None = None,
    *,
    log: bool = True,
) -> Telemetry:
    """
    Store a reading. The POST route passes the client's status to check if it's valid (R8).
    The seed passes None and stores the status based on what health evaluates to.
    The seed also passes log=False, so startup logs one summary line, not 200.
    """
    points, status = evaluate_reading(session, m)
    if claimed_status is not None and claimed_status != status:
        raise StatusMismatch(status)

    row = Telemetry(
        satellite_id=m.satellite_id,
        timestamp=to_db_time(m.timestamp),
        altitude=m.altitude,
        velocity=m.velocity,
        battery_temperature=m.battery_temperature,
        solar_panel_output=m.solar_panel_output,
        signal_strength=m.signal_strength,
        contact_window=m.contact_window,
        status=status,
        point_health=points,
    )

    session.add(row)
    try:
        session.commit()
    except IntegrityError as exc:  # UNIQUE(satellite_id, timestamp), A5
        session.rollback()
        raise DuplicateReading from exc
    # reads back the row from the database and reloads them right away
    session.refresh(row)

    if log:
        unhealthy = {name: h for name, h in points.items() if h != "healthy"}
        logger.info(
            "created reading id=%s satellite=%s status=%s unhealthy=%s",
            row.id,
            row.satellite_id,
            status,
            unhealthy,
        )
    return row


def delete_reading(session: Session, reading_id: uuid.UUID) -> bool:
    """Hard delete. Other readings' stored health is left alone (A3, R11)."""
    row = session.get(Telemetry, reading_id)
    if row is None:
        return False
    session.delete(row)
    session.commit()
    logger.info("deleted reading id=%s satellite=%s", reading_id, row.satellite_id)
    return True

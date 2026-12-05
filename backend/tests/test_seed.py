from collections import defaultdict
from datetime import UTC, datetime

from sqlmodel import Session, col, select

from app.health import evaluate
from app.models import Telemetry
from app.schemas import TelemetryRead
from app.seed import seed


def test_seed_follows_the_health_rules(engine):  # R30
    with Session(engine) as session:
        assert seed(session, now=datetime(2026, 12, 4, 12, tzinfo=UTC)) == 200
        rows = session.exec(
            select(Telemetry).order_by(col(Telemetry.satellite_id), col(Telemetry.timestamp))
        ).all()

    assert len({r.satellite_id for r in rows}) == 5
    assert {r.status for r in rows} == {"healthy", "warning", "critical"}

    # Replay each satellite's history: every stored health must match the rules.
    previous: dict[str, dict] = defaultdict(lambda: None)
    for row in rows:
        values = TelemetryRead.model_validate(row).model_dump(by_alias=True)
        points, status = evaluate(values, previous[row.satellite_id])
        assert (points, status) == (row.point_health, row.status)
        previous[row.satellite_id] = row.point_health

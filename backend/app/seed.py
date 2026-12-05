"""Demo data loaded at startup (A9, R30): 5 satellites x 40 readings, one every
36 minutes, covering the last 24 hours."""

import random
from datetime import UTC, datetime, timedelta

from sqlmodel import Session

from app.schemas import Measurements
from app.service import create_reading

SATELLITES = ["SAT-001", "SAT-002", "SAT-003", "SAT-004", "SAT-005"]
READINGS_PER_SATELLITE = 40
INTERVAL = timedelta(minutes=36)  # 40 x 36 min = 24 h


def _iso_z(dt: datetime) -> str:
    return dt.strftime("%Y-%m-%dT%H:%M:%SZ")


def _values(rng: random.Random, satellite: str, step: int) -> dict[str, float]:
    # Comfortably inside every healthy range (see health.THRESHOLDS)...
    values = {
        "altitude": rng.uniform(530, 570),
        "velocity": rng.uniform(7.55, 7.65),
        "batteryTemperature": rng.uniform(14, 22),
        "solarPanelOutput": rng.uniform(1000, 1400),
        "signalStrength": rng.uniform(-99, -91),
        "contactWindow": rng.uniform(9, 11),
    }
    # ...except two scripted excursions, so every status has rows to filter.
    if satellite == "SAT-004" and step >= READINGS_PER_SATELLITE - 10:  # last ~6 h
        values["batteryTemperature"] = rng.uniform(31, 34)  # warning band, 30-35 °C
    if satellite == "SAT-005" and step >= READINGS_PER_SATELLITE - 5:  # last ~3 h
        values["signalStrength"] = rng.uniform(-125, -120)  # critical, below -115 dBm
    return {name: round(v, 2) for name, v in values.items()}


def seed(session: Session, now: datetime | None = None) -> int:
    rng = random.Random(42)  # setting an arbitrary number here, just want to ensure fixed seed.
    now = (now or datetime.now(UTC)).replace(microsecond=0)
    start = now - READINGS_PER_SATELLITE * INTERVAL
    count = 0

    # Oldest first, through the same service as a POST, so each reading's
    # hysteresis sees that satellite's history in order.
    for step in range(READINGS_PER_SATELLITE):
        timestamp = _iso_z(start + (step + 1) * INTERVAL)
        for satellite in SATELLITES:
            measurements = Measurements.model_validate(
                {"satelliteId": satellite, "timestamp": timestamp, **_values(rng, satellite, step)}
            )
            create_reading(session, measurements, log=False)  # main logs one summary line
            count += 1
    return count

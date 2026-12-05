"""Health rules for telemetry readings (PRD A1a, A1b; R5-R7).

Pure functions with no I/O. The API, the seed and the tests all call
`evaluate`, so the thresholds exist in exactly one place.
"""

from dataclasses import dataclass
from typing import Literal

Health = Literal["healthy", "warning", "critical"]

SEVERITY: dict[Health, int] = {"healthy": 0, "warning": 1, "critical": 2}


@dataclass(frozen=True)
class Band:
    """A healthy range [low, high], inclusive, and the spread around it."""

    low: float
    high: float
    spread: float


# From PRD A1b. Keys are the API's camelCase field names.
# Holds the different threshold values with spread for handling alarm flagging.
THRESHOLDS: dict[str, Band] = {
    "altitude": Band(400, 2000, 100),  # km
    "velocity": Band(7.1, 7.8, 0.3),  # km/s
    "batteryTemperature": Band(0, 30, 5),  # °C
    "solarPanelOutput": Band(100, 2000, 100),  # W
    "signalStrength": Band(-110, -85, 5),  # dBm
    "contactWindow": Band(5, 15, 3),  # minutes
}


# Necessary helper to handle floating point numbers correctly.
def _edge(x: float) -> float:
    # 7.1 - 0.3 is 6.799999999999999 in floating point. Rounding the edges keeps
    # a boundary value like 6.8 on the side the PRD says it's on.
    return round(x, 9)


def zone(value: float, low: float, high: float, spread: float) -> Health:
    """Figures out which zone a value is in. Bounds are inclusive."""
    if _edge(low) <= value <= _edge(high):
        return "healthy"
    if _edge(low - spread) <= value <= _edge(high + spread):
        return "warning"
    return "critical"


def point_health(value: float, band: Band, previous: Health | None = None) -> Health:
    """
    One data point's health, with hysteresis (hysteresis is a design pattern where a system's state or output depends on both its current input and its recent history—most commonly implemented as dual thresholds (a deadband) to stop noisy signals from causing rapid toggling), so it doesn't flap (R6).

    If a point's health is getting better, it's when the value is inside the band by at least the spread.
    """
    raw = zone(value, band.low, band.high, band.spread)
    if previous is None or SEVERITY[raw] >= SEVERITY[previous]:
        return raw

    # Improving: means check again with every zone shrunk by the spread
    return zone(value, band.low + band.spread, band.high - band.spread, band.spread)


def rollup(points: dict[str, Health]) -> Health:
    """
    A satellite's status is its worst point (A1a, R7).

    If there is one critical point, then it's critical. Same for warning. Healthy is only if every point is in the 'healthy' zone.
    """
    return max(points.values(), key=SEVERITY.__getitem__)


def evaluate(
    values: dict[str, float], previous: dict[str, Health] | None = None
) -> tuple[dict[str, Health], Health]:
    """
    Health of every telemetry point, and the satellite status, for one reading.
    """
    previous = previous or {}
    points: dict[str, Health] = {
        name: point_health(values[name], band, previous.get(name))
        for name, band in THRESHOLDS.items()
    }
    return points, rollup(points)

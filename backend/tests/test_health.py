import pytest

from app.health import THRESHOLDS, evaluate, point_health, rollup

ALTITUDE = THRESHOLDS["altitude"]


def edge(x: float) -> float:
    return round(x, 9)


@pytest.mark.parametrize(
    ("value", "expected"),
    [
        (400, "healthy"),
        (2000, "healthy"),
        (399.9, "warning"),
        (300, "warning"),
        (2000.1, "warning"),
        (2100, "warning"),
        (299.9, "critical"),
        (2100.1, "critical"),
    ],
)
def test_altitude_zones_without_history(value, expected):  # R5
    assert point_health(value, ALTITUDE, None) == expected


@pytest.mark.parametrize("name", list(THRESHOLDS))
def test_every_point_has_inclusive_edges(name):  # R5, all six points
    band = THRESHOLDS[name]
    beyond = band.spread / 10
    assert point_health(band.low, band, None) == "healthy"
    assert point_health(band.high, band, None) == "healthy"
    assert point_health(edge(band.low - band.spread), band, None) == "warning"
    assert point_health(edge(band.high + band.spread), band, None) == "warning"
    assert point_health(band.low - band.spread - beyond, band, None) == "critical"
    assert point_health(band.high + band.spread + beyond, band, None) == "critical"


@pytest.mark.parametrize(
    ("previous", "value", "expected"),
    [
        ("healthy", 399, "warning"),  # worse: immediate
        ("healthy", 299, "critical"),
        ("warning", 250, "critical"),
        ("warning", 450, "warning"),  # better, but not past the margin
        ("warning", 500, "healthy"),
        ("warning", 1950, "warning"),  # same on the high side
        ("warning", 1900, "healthy"),
        ("critical", 350, "critical"),
        ("critical", 400, "warning"),
        ("critical", 500, "healthy"),
    ],
)
def test_hysteresis(previous, value, expected):  # R6
    assert point_health(value, ALTITUDE, previous) == expected


@pytest.mark.parametrize(
    ("points", "expected"),
    [
        ({"a": "healthy", "b": "healthy"}, "healthy"),
        ({"a": "healthy", "b": "warning"}, "warning"),
        ({"a": "warning", "b": "critical"}, "critical"),
        ({"a": "healthy", "b": "critical"}, "critical"),  # one critical is enough
    ],
)
def test_rollup(points, expected):  # R7
    assert rollup(points) == expected


def test_evaluate_uses_previous_point_health():
    values = {
        "altitude": 450,
        "velocity": 7.6,
        "batteryTemperature": 18,
        "solarPanelOutput": 1200,
        "signalStrength": -95,
        "contactWindow": 10,
    }
    points, status = evaluate(values)
    assert status == "healthy"
    points, status = evaluate(values, previous={"altitude": "warning"})
    assert points["altitude"] == "warning"
    assert status == "warning"

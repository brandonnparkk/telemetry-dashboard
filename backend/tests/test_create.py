import json
import uuid

import pytest

from app.health import THRESHOLDS
from tests.helpers import MISSING, add, reading, total


def test_create_returns_the_stored_reading(client):  # R3
    response = client.post("/telemetry", json=reading())
    assert response.status_code == 201
    data = response.json()
    uuid.UUID(data["id"])  # raises if the id isn't a UUID
    assert data["timestamp"] == "2026-12-04T10:00:00Z"
    assert data["status"] == "healthy"
    assert data["pointHealth"] == dict.fromkeys(THRESHOLDS, "healthy")
    assert total(client) == 1


@pytest.mark.parametrize(
    ("overrides", "field"),
    [
        ({"altitude": MISSING}, "altitude"),
        ({"timestamp": "2026-12-04T10:00:00"}, "timestamp"),  # no offset
        ({"timestamp": "2026-12-04T10:00:00+02:00"}, "timestamp"),  # offset, not Z
        ({"timestamp": "2026-13-45T99:00:00Z"}, "timestamp"),  # ends in Z, not a date
        ({"timestamp": 1764842400}, "timestamp"),  # not a string
        ({"altitude": 0}, "altitude"),
        ({"altitude": -5}, "altitude"),
        ({"velocity": 0}, "velocity"),
        ({"altitude": "550"}, "altitude"),  # numeric string
        ({"velocity": True}, "velocity"),  # boolean
        ({"batteryTemperature": "18"}, "batteryTemperature"),
        ({"solarPanelOutput": -1}, "solarPanelOutput"),
        ({"contactWindow": -0.5}, "contactWindow"),
        ({"satelliteId": "   "}, "satelliteId"),
        ({"status": "unknown"}, "status"),
    ],
)
def test_invalid_reading_is_rejected(client, overrides, field):  # R4
    response = client.post("/telemetry", json=reading(**overrides))
    assert response.status_code == 422
    assert any(err["loc"][:2] == ["body", field] for err in response.json()["detail"])
    assert total(client) == 0


def test_nan_is_rejected(client):  # R4: json.dumps writes NaN, which Python's parser accepts
    raw = json.dumps(reading(altitude=float("nan")))
    response = client.post("/telemetry", content=raw, headers={"content-type": "application/json"})
    assert response.status_code == 422
    assert total(client) == 0


def test_status_mismatch_is_rejected(client):  # R8
    response = client.post("/telemetry", json=reading(status="warning"))
    assert response.status_code == 422
    [error] = response.json()["detail"]
    assert error["loc"] == ["body", "status"]
    assert "healthy" in error["msg"]
    assert total(client) == 0


def test_status_uses_the_previous_reading(client):  # R6 through the API
    steps = [
        ("10:00", 550, "healthy"),
        ("11:00", 350, "warning"),
        ("12:00", 450, "warning"),  # back in range, but not past the spread
        ("13:00", 520, "healthy"),
    ]
    for time, altitude, expected in steps:
        data = add(client, timestamp=f"2026-12-04T{time}:00Z", altitude=altitude, status=expected)
        assert data["pointHealth"]["altitude"] == expected


def test_evaluate_previews_without_storing(client):  # R9
    body = reading(altitude=350, status=MISSING)
    response = client.post("/telemetry/evaluate", json=body)
    assert response.status_code == 200
    assert response.json()["status"] == "warning"
    assert response.json()["pointHealth"]["altitude"] == "warning"
    assert total(client) == 0


def test_evaluate_validates_like_create(client):  # R9
    response = client.post("/telemetry/evaluate", json=reading(altitude=0, status=MISSING))
    assert response.status_code == 422


def test_duplicate_reading_is_rejected(client):  # R13
    add(client)
    response = client.post("/telemetry", json=reading())
    assert response.status_code == 409
    assert total(client) == 1

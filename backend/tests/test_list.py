import pytest

from tests.helpers import add


def ids(response):
    return [item["id"] for item in response.json()["items"]]


def test_newest_first_with_id_tie_breaker(client):  # R1, A6
    a = add(client, timestamp="2026-12-04T09:00:00Z")
    b = add(client, timestamp="2026-12-04T11:00:00Z")
    c = add(client, satelliteId="SAT-2", timestamp="2026-12-04T11:00:00Z")  # same time as b
    response = client.get("/telemetry")
    assert response.status_code == 200
    assert response.json()["total"] == 3
    newest_first = ids(response)
    # UUIDs have no meaningful order, so b and c may come either way round.
    assert set(newest_first[:2]) == {b["id"], c["id"]}
    assert newest_first[2] == a["id"]
    # But always the same way: one-row pages don't overlap and match the full list.
    pages = [ids(client.get("/telemetry", params={"limit": 1, "offset": i})) for i in range(3)]
    assert [page[0] for page in pages] == newest_first
    assert ids(client.get("/telemetry")) == newest_first


def test_filters_combine(client):  # R2
    add(client, satelliteId="SAT-1", timestamp="2026-12-04T09:00:00Z")
    add(client, satelliteId="SAT-2", timestamp="2026-12-04T09:00:00Z")
    critical = add(
        client,
        satelliteId="SAT-1",
        timestamp="2026-12-04T10:00:00Z",
        altitude=100,
        status="critical",
    )

    response = client.get("/telemetry", params={"satelliteId": "SAT-1", "status": "critical"})
    assert ids(response) == [critical["id"]]
    assert response.json()["total"] == 1


def test_satellite_filter_is_exact(client):  # R2
    add(client, satelliteId="SAT-1")
    response = client.get("/telemetry", params={"satelliteId": "sat-1"})
    assert response.status_code == 200
    assert response.json()["items"] == []


def test_unknown_status_filter_is_422(client):  # R2
    assert client.get("/telemetry", params={"status": "on-fire"}).status_code == 422


def test_pagination(client):  # R14
    for i in range(120):
        add(client, timestamp=f"2026-12-04T{10 + i // 60:02d}:{i % 60:02d}:00Z")
    response = client.get("/telemetry", params={"limit": 50, "offset": 100})
    body = response.json()
    assert len(body["items"]) == 20
    assert (body["total"], body["limit"], body["offset"]) == (120, 50, 100)


@pytest.mark.parametrize("params", [{"limit": 0}, {"limit": 501}, {"offset": -1}])
def test_bad_page_params_are_422(client, params):  # R14
    assert client.get("/telemetry", params=params).status_code == 422


def test_sort_by_altitude(client):  # R15
    for hour, altitude in [(9, 900), (10, 500), (11, 700)]:
        add(client, timestamp=f"2026-12-04T{hour:02d}:00:00Z", altitude=altitude)
    response = client.get("/telemetry", params={"sort": "altitude", "order": "asc"})
    assert [item["altitude"] for item in response.json()["items"]] == [500, 700, 900]


# Three distinct values per field, all inside the healthy band (health.THRESHOLDS).
NEW_SORT_FIELDS = {
    "batteryTemperature": [25, 5, 15],
    "solarPanelOutput": [1800, 300, 900],
    "signalStrength": [-90, -105, -100],
    "contactWindow": [14, 6, 9],
}


@pytest.mark.parametrize("field", NEW_SORT_FIELDS)
def test_sort_by_other_data_points(client, field):  # R15
    values = NEW_SORT_FIELDS[field]
    for hour, value in zip([9, 10, 11], values, strict=True):
        add(client, timestamp=f"2026-12-04T{hour:02d}:00:00Z", **{field: value})
    for order, expected in [("asc", sorted(values)), ("desc", sorted(values, reverse=True))]:
        response = client.get("/telemetry", params={"sort": field, "order": order})
        assert response.status_code == 200
        assert [item[field] for item in response.json()["items"]] == expected


@pytest.mark.parametrize(
    "params", [{"sort": "status"}, {"sort": "battery_temperature"}, {"order": "up"}]
)
def test_bad_sort_params_are_422(client, params):  # R15
    assert client.get("/telemetry", params=params).status_code == 422

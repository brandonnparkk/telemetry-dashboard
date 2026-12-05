import uuid

from tests.helpers import add, total


def test_get_one_reading(client):  # R10
    created = add(client)
    response = client.get(f"/telemetry/{created['id']}")
    assert response.status_code == 200
    assert response.json() == created


def test_get_unknown_reading_is_404(client):  # R10
    assert client.get(f"/telemetry/{uuid.uuid4()}").status_code == 404


def test_malformed_id_is_422(client):  # R10
    assert client.get("/telemetry/not-a-uuid").status_code == 422


def test_delete_reading(client):  # R11
    created = add(client)
    assert client.delete(f"/telemetry/{created['id']}").status_code == 204
    assert client.get(f"/telemetry/{created['id']}").status_code == 404
    assert total(client) == 0
    # Deleting again: already gone.
    assert client.delete(f"/telemetry/{created['id']}").status_code == 404


def test_new_reading_does_not_reuse_a_deleted_id(client):
    first = add(client, timestamp="2026-12-04T10:00:00Z")
    client.delete(f"/telemetry/{first['id']}")
    second = add(client, timestamp="2026-12-04T11:00:00Z")
    assert second["id"] != first["id"]


def test_data_persists_between_requests(client):  # R12
    # Two separate requests, one connection: the second sees the first's write.
    created = add(client)
    assert client.get(f"/telemetry/{created['id']}").json()["satelliteId"] == "SAT-1"

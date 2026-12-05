MISSING = object()  # pass as a value to drop that field


def reading(**overrides):
    body = {
        "satelliteId": "SAT-1",
        "timestamp": "2026-12-04T10:00:00Z",
        "altitude": 550,
        "velocity": 7.6,
        "batteryTemperature": 18,
        "solarPanelOutput": 1200,
        "signalStrength": -95,
        "contactWindow": 10,
        "status": "healthy",
    }
    body.update(overrides)
    return {k: v for k, v in body.items() if v is not MISSING}


def add(client, **overrides):
    response = client.post("/telemetry", json=reading(**overrides))
    assert response.status_code == 201, response.json()
    return response.json()


def total(client):
    return client.get("/telemetry").json()["total"]

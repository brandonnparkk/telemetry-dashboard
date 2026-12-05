# Satellite Telemetry Dashboard

Operators view, filter, add and delete telemetry readings from a fleet of satellites. The server works out a health status for each reading (`healthy`, `warning` or `critical`) from its six data points.

<!-- Screenshot: add a dashboard screenshot here once the frontend exists. -->

Status: the backend API is done and tested. The React frontend and `docker compose` are not built yet (see [Frontend](#frontend-coming-soon) and [Docker Compose](#docker-compose-coming-soon)).

## Quick start (backend)

Needs [uv](https://docs.astral.sh/uv/). uv installs Python 3.13 if you don't have it.

```bash
cd backend
uv sync
uv run fastapi dev
```

- The API runs at `http://localhost:8000`.
- Interactive API docs are at `http://localhost:8000/docs`.
- `fastapi dev` needs no path, because `pyproject.toml` sets `[tool.fastapi] entrypoint = "app.main:app"`.

The database starts with 200 seeded readings: 5 satellites (`SAT-001` to `SAT-005`), one reading every 36 minutes over the last 24 hours. The values come from a fixed random seed, and two scripted excursions make sure every status has rows.

Settings are optional, because each one has a default. To change one:

```bash
cp .env.example .env
```

| Setting | Default | Effect |
|---|---|---|
| `SEED_DATA` | `true` | `false` starts with an empty database. |
| `DATABASE_URL` | `sqlite://` | In-memory SQLite. Data lasts until the server stops. |

## Docker

Backend image only:

```bash
docker build -t telemetry-api backend
docker run --rm -p 8000:8000 telemetry-api
```

The API is then at `http://localhost:8000`. Pass settings with `-e`, for example `-e SEED_DATA=false`.

The container runs one worker on purpose. Each process would get its own in-memory database, so a second worker would split the data.

Note: the image has not been verified with a local build in this environment yet.

### Docker Compose (coming soon)

> **Not built yet.** `docker compose up` will start the API and the web app together (R27). `compose.yml` doesn't exist yet; it comes with the frontend.

## Tests and lint

From `backend/`:

```bash
uv run pytest
uv run ruff check .
uv run ruff format --check .
```

The suite has 75 tests (pytest counts each parametrized case). It covers every `/telemetry` route, the health rules (zone edges, hysteresis, roll-up), concurrent duplicate POSTs, and the seed. Each test uses its own empty in-memory database.

## API

JSON with camelCase fields. Full schema at `/docs`.

| Method | Path | Success | Errors |
|---|---|---|---|
| GET | `/telemetry` | 200 | 422 |
| POST | `/telemetry` | 201 | 409 duplicate, 422 |
| POST | `/telemetry/evaluate` | 200 | 422 |
| GET | `/telemetry/{id}` | 200 | 404, 422 (id not a UUID) |
| DELETE | `/telemetry/{id}` | 204 | 404, 422 (id not a UUID) |

`GET /health` returns `{"status": "ok"}` and touches no data.

`GET /telemetry` query parameters:

| Param | Values | Default |
|---|---|---|
| `satelliteId` | exact match | none |
| `status` | `healthy`, `warning`, `critical` | none |
| `sort` | `timestamp`, `altitude`, `velocity`, `batteryTemperature`, `solarPanelOutput`, `signalStrength`, `contactWindow` | `timestamp` |
| `order` | `asc`, `desc` | `desc` |
| `limit` | 1–500 | 50 |
| `offset` | 0 or more | 0 |

`id` breaks ties, so pages stay stable. The response is an envelope: `{"items": [...], "total": 200, "limit": 50, "offset": 0}`.

Create a reading:

```bash
curl -X POST http://localhost:8000/telemetry \
  -H 'Content-Type: application/json' \
  -d '{"satelliteId": "SAT-100", "timestamp": "2026-12-05T12:00:00Z",
       "altitude": 550, "velocity": 7.6, "batteryTemperature": 18,
       "solarPanelOutput": 1200, "signalStrength": -95, "contactWindow": 10,
       "status": "healthy"}'
```

Response, 201:

```json
{
  "id": "3dfeca2a-47cf-49d2-9787-95c9a5b11ab2",
  "satelliteId": "SAT-100",
  "timestamp": "2026-12-05T12:00:00Z",
  "altitude": 550.0,
  "velocity": 7.6,
  "batteryTemperature": 18.0,
  "solarPanelOutput": 1200.0,
  "signalStrength": -95.0,
  "contactWindow": 10.0,
  "status": "healthy",
  "pointHealth": {
    "altitude": "healthy",
    "velocity": "healthy",
    "batteryTemperature": "healthy",
    "solarPanelOutput": "healthy",
    "signalStrength": "healthy",
    "contactWindow": "healthy"
  }
}
```

Rules that differ from a plain CRUD API:

- `timestamp` must be ISO 8601 UTC ending in `Z`. `+00:00` or no offset gets 422 (A4).
- `status` must match the status the server calculates, or you get 422 naming the expected value (R8). Call `POST /telemetry/evaluate` with the same body minus `status` to preview it.
- A second reading for the same satellite and timestamp gets 409 (A5).
- Numbers are strict: `"550"`, `true` and `NaN` are rejected. `altitude` and `velocity` must be above 0; `solarPanelOutput` and `contactWindow` must be 0 or more.

## Health rules

Each data point has a healthy range (inclusive) and a spread, from `backend/app/health.py`:

| Data point | Healthy range | Spread |
|---|---|---|
| `altitude` | 400 – 2000 km | ±100 |
| `velocity` | 7.1 – 7.8 km/s | ±0.3 |
| `batteryTemperature` | 0 – 30 °C | ±5 |
| `solarPanelOutput` | 100 – 2000 W | ±100 |
| `signalStrength` | -110 – -85 dBm | ±5 |
| `contactWindow` | 5 – 15 min | ±3 |

- Inside the range is **healthy**. Outside it, but within the spread, is **warning**. Beyond that is **critical**.
- **Hysteresis:** a point gets worse as soon as it enters a worse zone, but only gets better once it is inside the better zone by at least the spread. "Previous" is the same satellite's latest reading with an earlier timestamp. Example: altitude was a warning, so 450 km stays a warning and 500 km is healthy.
- **Satellite status** is its worst point.
- Stored health is never recalculated. A backdated reading or a delete doesn't change other readings (A3).

## Design notes

- **In-memory SQLite.** `StaticPool` keeps one shared connection, so every request sees the same data (R12). A process-wide `DB_LOCK` is held for every request that uses the database. That makes "read previous reading, evaluate, insert" atomic. It also means one worker only.
- **No persistence.** Data lasts only while the app runs. A restart wipes it and reloads the seed (R12, R30).
- **No auth,** by decision (A8). Anyone who can reach the API can add or delete.
- **Layers:** router (HTTP, status codes) → service (write path and health) → repository (SQL). `health.py` is pure functions, shared by the API, the seed and the tests.

Requirements and assumptions: [docs/prd.md](docs/prd.md). Design and trade-offs: [docs/design-doc.md](docs/design-doc.md).

## Project layout

```
backend/
  app/
    main.py              app, startup (tables + seed), /health
    config.py            settings from env or .env
    db.py                engine, DB_LOCK, session dependency
    routers/telemetry.py routes
    service.py           write path
    repository.py        queries
    health.py            thresholds and health rules
    models.py            table
    schemas.py           request/response models and validation
    seed.py              demo data
  tests/                 pytest suite
  Dockerfile
  pyproject.toml
docs/
  prd.md                 requirements (R1–R30), assumptions
  design-doc.md          design
```

## Frontend (coming soon)

> **Not built yet.** Planned: React with Vite, run with pnpm from `frontend/`. Run and test commands go here once it exists.

## What's next

- Build the frontend (R16–R24) and its tests.
- Add `compose.yml` so `docker compose up` runs both services (R27).
- Further work is listed in the design doc: [What I'd do next](docs/design-doc.md#what-id-do-next).

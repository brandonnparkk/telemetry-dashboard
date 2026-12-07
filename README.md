# Satellite Telemetry Dashboard

Operators view, filter, add and delete telemetry readings from a fleet of satellites. The server works out a health status for each reading (`healthy`, `warning` or `critical`) from its six data points.

![Satellite Telemetry Dashboard: readings table with health-highlighted cells, filters, and Add Reading button](docs/images/dashboard.png)

Status: the backend API and the React dashboard are done and tested. `docker compose up --build` runs both (see [Docker Compose](#docker-compose)).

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

## Quick start (frontend)

Needs Node `^22.22.2`, `^24.15.0` or `>=26` (what jsdom and vitest require) and pnpm (the version is pinned by `packageManager` in `package.json`; `corepack enable` picks it up). Start the API first, then from `frontend/`:

```bash
pnpm install
pnpm dev
```

- The dashboard runs at `http://localhost:5173`.
- Vite proxies `/telemetry` to the API at `http://localhost:8000`, so the browser sees one origin and the API needs no CORS.
- `pnpm build` type checks and writes the static bundle to `dist/`. `pnpm preview` serves it.

## Docker Compose

API and web app together (R27), from the repo root:

```bash
docker compose up --build
```

- The dashboard is at `http://localhost:8080`.
- The API is also published at `http://localhost:8000` (docs at `/docs`). Stop a local `fastapi dev` first, or the port clashes.
- The `web` image builds the frontend and serves it with nginx, which proxies `/telemetry` to the `api` service. Same origin, so no CORS.
- `web` waits until the API's `/health` check passes.
- The database is still in-memory: restarting the containers wipes added readings and reloads the seed data (unless `SEED_DATA=false`).
- `SEED_DATA=false docker compose up --build` starts with an empty database.
- The API container runs one worker on purpose. Each process would get its own in-memory database, so a second worker would split the data.

Stop with `docker compose down`.

## Tests and lint

From `backend/`:

```bash
uv run pytest
uv run ruff check .
uv run ruff format --check .
```

The suite has 75 tests (pytest counts each parametrized case). It covers every `/telemetry` route, the health rules (zone edges, hysteresis, roll-up), concurrent duplicate POSTs, and the seed. Each test uses its own empty in-memory database.

From `frontend/`:

```bash
pnpm test
pnpm exec tsc -b
pnpm lint
```

Vitest + React Testing Library, 52 tests. They cover form validation and the status preview, point highlighting, filtering, deleting, the error banner and the API client. `fetch` is mocked, so the API doesn't need to run. The responsive layout (R21) has no automated test; it was checked by hand (see [Frontend](#frontend)).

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

### Changes from the brief

The API keeps the brief's paths and its `satelliteId` and `status` query parameters, but changes its contract in these places. IDs point to [docs/prd.md](docs/prd.md) (A = assumption, R = requirement, OQ = open question).

| Change | Reason | Backed by |
|---|---|---|
| `GET /telemetry` returns `{items, total, limit, offset}`, not a bare list. | An unbounded list breaks down as data grows, and the table needs `total` for its page controls. | A10, R14, OQ9 |
| `GET /telemetry` adds optional `sort`, `order`, `limit` and `offset`. | Once results are paged, sorting has to happen on the server. | A7, R14, R15 |
| `POST /telemetry` requires every data point chosen in A2 (some come from outside the brief), plus `status`. | Health is worked out from all six points, so none can be missing. | A2, R4 |
| `status` must match the status the server calculates, or the POST gets 422 naming the expected value. | Stored status always follows the health rules, and a client with a wrong value finds out. | R7, R8 |
| New route `POST /telemetry/evaluate` returns `{status, pointHealth}` and stores nothing. | Lets a client get the status to send before it POSTs. | R9 |
| `timestamp` must be UTC ending in `Z`; `+00:00`, other offsets and no offset get 422. | One time zone for every reading, with no local-time or daylight-saving drift. | A4, R4, OQ5 |
| Stricter numbers: measurements must be finite JSON numbers, and `solarPanelOutput` and `contactWindow` must be 0 or more. | A string or `NaN` can't be checked against the health ranges, and negative power or contact time is impossible. | R4 |
| Each reading includes `pointHealth`, the health of every data point. | Shows which point caused the status. | A1b, R1, R3, OQ2 |
| A second reading for the same satellite and timestamp gets 409. | Stops double-submitted readings; a unique constraint enforces it. | A5, R13, OQ6 |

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
frontend/
  src/
    App.tsx              page: header, form toggle, filters, table, paging
    api/                 fetch client, error parsing, types
    hooks/               useTelemetry (list state), useStatusPreview
    components/          table, filters, add form, delete, paging, banners
    lib/                 formatting and form validation
    test/                test setup and fetch mock
  Dockerfile             build stage, then nginx
  nginx.conf             serves the bundle, proxies /telemetry
  vite.config.ts         dev proxy, test config
compose.yml              api + web
docs/
  prd.md                 requirements (R1–R30), assumptions
  design-doc.md          design
```

## Frontend

React 19, TypeScript, Vite, Tailwind CSS v4, Vitest + React Testing Library, oxlint. It talks to the API only through `/telemetry`.

- **Table** of readings, newest first, with a status badge (color, icon and text) (R16). Warning and critical cells are highlighted, so you can see which point caused the status (R17).
- **Filters** by satellite ID and status; applying goes back to page 1, Clear shows everything (R18).
- **Add form** behind the "Add Reading" button. Fields are checked inline before anything is sent. Once the measurements are valid, it calls `POST /telemetry/evaluate` and shows the status the server calculated, which is what Submit sends (R19). If another reading changed the status in between, the 422 triggers a recalculation and asks you to resubmit (R8). A 409 says the reading already exists.
- **Delete** asks for confirmation first. A 404 just refreshes the table (R20).
- **Responsive:** the form stacks into one column and the table scrolls sideways on narrow screens (R21). This is checked by hand, not by an automated test: on 2026-12-06, at a 375px-wide viewport against the Docker stack, the page didn't scroll sideways, the form was one column, the filters wrapped and the table scrolled inside its own bordered box.
- **Loading, empty and error states:** a spinner, "No telemetry yet" or "No readings match these filters", and a banner with Retry when the API is unreachable (R22).
- **Sort** by clicking a column header; a second click flips the direction (R23).
- **Paging:** Previous / Next with "1–50 of 200", 50 rows per page; filters and sort are kept (R24).

## What's next

- Filters and sort in the URL (R29).
- A live demo deploy (R28): the static frontend on Vercel, with a rewrite that sends `/telemetry` to the API, and the API container on a host such as Fly.io or Render, with exactly one instance. The deploy notes are in the design doc: [Testing and rollout](docs/design-doc.md#testing-and-rollout).
- A job that recalculates stored health for later readings after a backdated insert or a delete, if ops needs it. Stored health stays immutable by design (A3).
- Further work is listed in the design doc: [What I'd do next](docs/design-doc.md#what-id-do-next).

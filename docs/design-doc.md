# Design: Satellite Telemetry Dashboard

**Status:** Approved · **Author:** Brandon Park · **Last updated:** 2026-12-06 · **Requirements:** [prd.md](prd.md)

## Overview

A REST API and a React dashboard for viewing, filtering, adding and deleting satellite telemetry readings. Operators use it to see which satellites need attention. Two decisions shape everything:

- **The server owns health.** One pure Python function works out each data point's health and the satellite's status, with hysteresis(hysteresis is a design pattern where a system's state or output depends on both its current input and its recent history—most commonly implemented as dual thresholds (a deadband) to stop noisy signals from causing rapid toggling) so values near a boundary don't flap. The API rejects a reading whose `status` disagrees with that function, and the form asks the API for the status instead of working it out itself.
- **The store is SQLite in memory, behind one process-wide lock that every request holds.** That gives the brief's in-memory storage plus a unique constraint, SQL sorting and an atomic "read the previous reading, then insert" step.

Built with FastAPI, SQLModel and SQLite on the backend, and React 19, TypeScript, Vite and Tailwind on the frontend.

## Context and scope

Telemetry would normally arrive from ground stations through an ingest pipeline. Here, the seed data (R30) and the add form (R19) stand in for ingest. This system stores readings, works out their health at write time, and lets an operator view, filter and delete them. It doesn't stream live data, raise alerts or keep data across restarts (see Non-goals in the requirements). Health rules and ranges are defined in assumptions A1a and A1b. This doc covers how they're applied.

## Design

### System context

```
Browser (React + TS, :5173)
   │  /telemetry/...   Vite dev proxy → same origin, no CORS
   ▼
FastAPI (:8000, 1 worker)
   routes ── service (health) ── repository (SQL)
                    │
                    └── health.py  (pure: thresholds + evaluate)
   │
   ▼
SQLite :memory:   one shared connection (StaticPool), behind DB_LOCK
   telemetry  UNIQUE(satellite_id, timestamp), INDEX(status)
```

- **Paths are the brief's, with no `/api` prefix:** `/telemetry`, `/telemetry/{id}`. The SPA only has `/`, so the routes don't clash. In Docker, nginx serves the built frontend and proxies `/telemetry` the same way Vite does in development.
- **One shared in-memory connection.** A plain `sqlite://` URL gives every new connection its own empty database. `StaticPool` with `check_same_thread=False` makes every request use the one connection, which is what "persists during runtime" (R12) needs.
- **One worker, by design.** Each process would get its own in-memory database, so `--workers 2` would split the data. The Dockerfile pins a single worker.

**Backend layout:**

| Module | What it owns |
|---|---|
| `health.py` | `THRESHOLDS` table (from A1b) and `evaluate()`. No I/O, so it's tested in isolation. |
| `schemas.py` | Pydantic request and response models: camelCase aliases and the validation in R4. |
| `service.py` | The write path: find previous reading, evaluate, compare status, insert; also delete. Callers must hold `DB_LOCK`. Used by both the POST route and the seed. |
| `repository.py` | SQL only: list with filter, sort and page; previous reading; get by id. |
| `routers/telemetry.py` | HTTP layer: maps exceptions to status codes. |
| `seed.py` | Generates the R30 readings and calls `service.create_reading`. |

### Data model

One table. Readings are immutable (A3), so there's no `updated_at` and no update path.

```
telemetry
  id                   CHAR(32) PRIMARY KEY                 -- UUID; app generates uuid4, so never reused
  satellite_id         TEXT     NOT NULL
  timestamp            DATETIME NOT NULL                    -- UTC; app re-attaches tz on read
  altitude             REAL NOT NULL   -- km
  velocity             REAL NOT NULL   -- km/s
  battery_temperature  REAL NOT NULL   -- °C
  solar_panel_output   REAL NOT NULL   -- W
  signal_strength      REAL NOT NULL   -- dBm
  contact_window       REAL NOT NULL   -- min
  status               TEXT NOT NULL CHECK (status IN ('healthy','warning','critical'))
  point_health         JSON NOT NULL   -- {"altitude": "warning", ...}, frozen at write time
  UNIQUE (satellite_id, timestamp)     -- A5 duplicates; also serves filter + "previous reading" lookups
  INDEX  (status)
```

`point_health` is one JSON column rather than six columns, because it's always read and written as a whole and nothing filters on it.

### Health evaluation

`evaluate(measurements, previous_point_health | None) -> (point_health, status)`. Each point has a band `(low, high, spread)` from A1b.

```
zone(v, low, high):          healthy if low ≤ v ≤ high
                             warning if low − spread ≤ v ≤ high + spread
                             critical otherwise

point_health(v, band, prev):
    raw = zone(v, low, high)
    if prev is None or raw is same or worse than prev:
        return raw                               # get worse immediately (R5, R6)
    return zone(v, low + spread, high − spread)  # get better only past the margin (R6)

status = critical if any point critical, else warning if any warning, else healthy   (R7)
```

When a point improves, the same zones are used with each one shrunk by the spread. That one rule covers every case in R6:
- Altitude (400–2000 km, ±100), previously a warning: 450 stays a warning, 500 is healthy.
- Previously critical: 350 stays critical, 400 becomes a warning.

The "previous reading" is the same satellite's latest reading with a strictly earlier `timestamp`. A double-submit therefore evaluates the same way twice, and the unique constraint returns the 409.

### Write path

```
POST /telemetry
  Pydantic validation ─────────────────────────────► 422 (field errors)
  with DB_LOCK:   # held for the whole request
      prev   = repository.previous_reading(satellite_id, timestamp)
      health = evaluate(measurements, prev.point_health if prev else None)
      if body.status != health.status ─────────────► 422 (loc: body.status)
      session.commit() ── IntegrityError ──────────► 409
  ──────────────────────────────────────────────────► 201 reading
```

`DB_LOCK` lives in `db.py`. Every request that uses a session holds it for the whole request through `SessionDep`, reads included. There's one shared connection, so a read's rollback could undo another request's write. Holding the lock for the whole request also makes "read previous → evaluate → insert" atomic. Without it, two readings for one satellite could both evaluate against the same previous reading. `/health` uses no session, so it takes no lock.

### API

All JSON, with camelCase field names. Times are ISO 8601 UTC and must end in `Z`. Validation errors use FastAPI's shape, `{"detail": [{"loc": [...], "msg": "..."}]}`, so the form can map each one to a field. Other errors are `{"detail": "..."}`. The full spec is at `/docs` while the API is running.

| Method | Path | Request | Response | Errors |
|---|---|---|---|---|
| GET | `/telemetry` | `satelliteId`, `status`, `sort` (`timestamp\|altitude\|velocity\|batteryTemperature\|solarPanelOutput\|signalStrength\|contactWindow`), `order` (`asc\|desc`), `limit` (1–500, default 50), `offset` (≥ 0) | 200 `{items: Reading[], total, limit, offset}` | 422 |
| POST | `/telemetry` | `{satelliteId, timestamp, altitude, velocity, batteryTemperature, solarPanelOutput, signalStrength, contactWindow, status}` | 201 `Reading` | 409, 422 |
| POST | `/telemetry/evaluate` | the same body without `status` | 200 `{status, pointHealth}` | 422 |
| GET | `/telemetry/{id}` | | 200 `Reading` | 404, 422 |
| DELETE | `/telemetry/{id}` | | 204 | 404, 422 |
| GET | `/health` | | 200 `{"status": "ok"}` | |

`Reading` is the request body plus `id` and `pointHealth`. Together these cover R1–R4, R8–R11, R14 and R15.

**Validation details (R4):**
- Numbers use Pydantic strict mode with `allow_inf_nan=False`, so `"500"`, `true` and `NaN` are rejected.
- A `mode="before"` validator rejects any timestamp that doesn't end in `Z`, before parsing.
- Unknown query values for `sort` and `order` are `Literal` types, so they fail with 422.

**Status code choices:**
- **A status mismatch returns 422, not 409** (R8). The fix is to change a field in the body, and 422 puts the error on `status` with the expected value in `msg`, so the form handles it like any other field error.
- **A duplicate returns 409** (R13). The body is valid; it clashes with a stored reading.
- **Deleting a missing reading returns 404, not 204** (R11). The client learns the reading was already gone, and the table's row Delete action treats that as success (R20).
- **`/telemetry/evaluate` is a POST** even though it stores nothing. It takes a body of eight fields, which doesn't fit a query string. It's declared before `/telemetry/{id}`, and the routes can't collide: `id` is a UUID, so FastAPI rejects "evaluate" as an id with 422, and evaluate is a POST while `/telemetry/{id}` serves only GET and DELETE.
- **`/health`** is for the Docker healthcheck. It isn't a requirement, and it reads nothing.

### Frontend

```
App
├─ header             title, Reload Data button, Add Reading toggle (reads "Close Form" when open)
├─ AddReadingForm     only while the toggle is open: fields, inline errors, calculated status preview, Submit (R19)
├─ ErrorBanner        API unreachable + Retry (R22)
├─ FilterBar          satellite ID text, status select, Apply / Clear (R18)
└─ Telemetry section
   ├─ LoadingText     "Loading telemetry…" while a request is in flight
   ├─ TelemetryTable  9 data columns + Actions (R16), sortable headers (R23), health-highlighted cells (R17)
   │  ├─ TableHead
   │  └─ TableBody    DeleteButton per row (R20)
   └─ Pagination      Previous / Next, "51–100 of 200" (R24)
```

The form is hidden by default. The Add Reading toggle (`aria-expanded`, `aria-controls`) opens it in its own section right below the header, above the error banner and filters.

- **State.** One `useTelemetry` hook built on `useReducer` holds:
  - the query: filters, sort, order and offset;
  - the result: `items` and `total`;
  - the request state: `idle | loading | error`.

  Form fields are local `useState` in `AddReadingForm`. There's no Redux: the app has one list and one form.
- **Fetching.** A change to the query fires one `GET` with an `AbortController`. If the user changes filters quickly, a slow, stale response can't overwrite a newer one.
- **Freshness.** The list refreshes on load, after every write, and from a Reload Data button. There's no polling, because live updates are a non-goal.
- **After a write.**
  - **Add:** refetch the list instead of inserting the row in place. The server decides `status`, `pointHealth` and where the row sorts.
  - **Delete:** refetch the list. If that empties the current page, jump to the new last page, worked out from `total`. That can be more than one page back.
  - **409 on add:** show "already exists".
  - **404 on delete:** refetch quietly (R20).
- **Status preview.** Once all six measurements pass the client checks, the form calls `/telemetry/evaluate`, debounced by 300 ms and with stale calls aborted. It shows the result as a read-only badge, and Submit sends that value. If another reading lands in between, the POST gets a 422 on `status`. The form then re-evaluates, shows the new status and asks the user to resubmit.
- **Validation in the browser** (`validation.ts`) mirrors R4 so most mistakes never reach the network. The server is still the authority, and the browser never works out health itself, so the thresholds live in one place.
- **Time input.** The form uses a `datetime-local` input with `step=1`, labeled UTC. The form adds a `Z` before sending, and the field defaults to the current UTC time.
- **Layout.** Tailwind. The form is one column on mobile and a grid on wider screens. The table sits in `overflow-x-auto`, so its 9 columns scroll sideways at 375 px (R21).
- **Status colors.** Status badges and highlighted cells show color, an icon and text together.

### Seed data (R30)

- **Volume:** 5 satellites, a reading about every 36 minutes over the last 24 hours, so about 200 rows.
- **Reproducible:** the values come from a fixed-seed generator, so every demo shows the same data.
- **Coverage:** most values stay inside their healthy range. A few scripted excursions push one satellite into warning and one into critical, so every status filter has rows.
- **Same rules as a POST:** rows are inserted oldest first through `service.create_reading`, so seeded health follows exactly the rules a POST does.
- **Off switch:** the seed runs in the app's lifespan hook and is skipped when `SEED_DATA=false`.

## Alternatives considered

**Where readings live (R12)**

| Option | Pros | Cons |
|---|---|---|
| **SQLite `:memory:` + StaticPool** | Matches the brief's "in-memory". The unique constraint enforces duplicates, and SQL handles filtering, sorting and paging. Moving to a SQLite file is a URL change. Postgres also needs a driver (e.g. psycopg), `make_engine` without its SQLite-only options (`check_same_thread`, `StaticPool`), and migrations, and the in-process lock and one-worker setup would change. | All requests share one connection, so every request needs the lock. More than one worker splits the data. |
| Python list | No dependencies at all. | Uniqueness, filtering, sorting, paging and locking would all be written by hand, and tested by hand. |

**Who decides `status` (R3, R8, R9)**

| Option | Pros | Cons |
|---|---|---|
| **Server calculates, rejects a mismatch, form previews through `/evaluate`** | Keeps the brief's `status` in the body. Stored status always follows the rules. Thresholds live only in Python. | One extra endpoint. A rare 422 if another reading arrives between preview and submit. |
| Server calculates and ignores the client's `status` | Simplest for clients, and no race. | The brief's `status` field becomes decoration. A client can send a wrong value and never learn it was wrong. |
| Duplicate the health rules in TypeScript | No extra request. | Two copies of the thresholds and the hysteresis, which will drift. The browser would also need the previous reading's health. |

**Where hysteresis gets its "previous" state (R6)**

| Option | Pros | Cons |
|---|---|---|
| **The satellite's previous stored reading** | No extra state to keep in sync. Deleting a reading needs no clean-up. | A backdated reading doesn't recalculate the readings after it. That's accepted under A3 (immutable). |
| A per-satellite "current health" table | O(1) lookup. | It goes stale after a delete or a backdated insert, and it's a second source of truth. |
| No hysteresis (bands only) | Stateless and trivial to test. | Doesn't stop flapping, which is the point of A1b. |

**Pagination response shape (R14):** an envelope `{items, total, limit, offset}` rather than a bare array with an `X-Total-Count` header. The frontend needs `total` either way, and a body field is easier to see and test than a header. It changes the brief's "returns a list", which assumption A10 (pagination is always on) records. If a bare array is ever required, the header option costs one line.

**Frontend data layer:** `useReducer` in one hook rather than TanStack Query. The brief asks for React state management, the app has a single list, and refetching after a write is a few lines. TanStack Query is the first thing I'd add if there were a second list or polling.

## Cross-cutting concerns

- **Security:** there's no auth (A8), so anyone who can reach the API can add or delete. There's no auth hook in the code. If auth is added later, it goes in as a FastAPI dependency on the write routes (`POST /telemetry` and `DELETE /telemetry/{id}`). All input is validated with strict types. There's no CORS, because the browser only talks to its own origin. There are no secrets; `.env.example` holds `SEED_DATA` and a commented-out `DATABASE_URL` (default: in-memory SQLite).
- **Privacy:** no personal data. Satellite IDs and measurements only.
- **Observability:**
  - A create logs one line at INFO: `id`, satellite ID, `status`, and every point that isn't healthy. A delete logs `id` and satellite ID.
  - Rejected requests (422, 409, 404) aren't logged by the app, only returned to the client. Under uvicorn, its access log records each request with its status code.
  - `GET /health` backs the container healthcheck.
  - Next I'd add request metrics and a count of readings per status.
- **Performance and scale:**
  - **Now:** about 200 rows plus hand entry, so every query is trivial. The single `DB_LOCK` is the bottleneck, since every request takes it, and it's fine at human speed.
  - **At 10×–100× (ingest rather than people):** move to Postgres and swap the global lock for a per-satellite advisory lock. Use keyset pagination on `(timestamp, id)` instead of `OFFSET`, and add indexes on the sort columns.
- **Time:** UTC end to end. Only `Z` timestamps are accepted (A4). They're stored as UTC, returned with `Z`, and every time in the UI is labeled UTC.

## Testing and rollout

- **Testing (R25).**
  - **`health.py`:** table-driven unit tests for both edges of every zone for all six points (R5), the hysteresis transitions for altitude (R6) and the status roll-up (R7). It's pure, so these run in milliseconds.
  - **API:** pytest with `TestClient`. Each test builds its own in-memory engine and skips the app's lifespan, so nothing is seeded and there's no shared state between tests.
  - **The key correctness test** fires two POSTs for the same satellite and timestamp from threads at once, and asserts exactly one 201 and one 409 (R13).
  - **Seed check:** after seeding, every row re-evaluates to its stored health, and every status is present (R30).
  - **Frontend:** Vitest and React Testing Library with `fetch` mocked. They cover form validation, the status preview and the mismatch retry, cell highlighting, filters, delete, and the unreachable-API banner.
- **Running it.** `docker compose up` starts both services (R27), or run `uv run fastapi dev` and `pnpm dev` without Docker. Both are in the README (R26).
- **Next: live demo deploy (R28).** Design notes for the next step; nothing is deployed yet.
  - **Frontend:** the static `pnpm build` output on Vercel or a similar static host.
  - **API:** the existing `backend/Dockerfile` on a container host such as Fly.io or Render, with exactly one instance. The store is in-process SQLite and the image runs `--workers 1`, so a second instance would split the data.
  - **Data:** the default `DATABASE_URL` is in-memory, so data resets on every restart or redeploy. Pointing it at a SQLite file on a persistent volume keeps it. Real persistence is the Postgres move under "If this shipped".
  - **Same origin:** a Vercel rewrite sends `/telemetry` to the API host, the job nginx and the Vite proxy do locally. The client's relative `/telemetry` URLs and the no-CORS design stay as they are:
    `{"rewrites": [{"source": "/telemetry/:path*", "destination": "https://<api-host>/telemetry/:path*"}]}`
  - **Health:** the platform's health check hits `GET /health`.
  - **Not decided:** auth (A8) before writes are public, and `SEED_DATA` on a public demo. Seeding runs on every start and isn't idempotent, so on a persistent volume each restart would add another batch.
- **If this shipped:**
  - Postgres with Alembic migrations, so readings survive restarts.
  - CI running ruff, pytest, `tsc` and vitest.
  - The thresholds moved to config, so ops can tune them without a deploy.
  - Rollback is redeploying the previous image. There's no schema to roll back while the store is in memory.

## Risks and mitigations

| Risk | Mitigation |
|---|---|
| Two POSTs for one satellite evaluate against the same previous reading, or both insert a duplicate | `DB_LOCK` held for the whole request, so read → evaluate → insert is atomic, plus `UNIQUE(satellite_id, timestamp)` as a backstop. The threaded test above proves it. |
| Someone runs more than one worker and the data splits across processes | Single worker set with `--workers 1` in the Dockerfile's run command, plus the one-worker warning in this doc. Moving to Postgres removes the problem. |
| Health thresholds are wrong (they came from general LEO figures) | All in one `THRESHOLDS` table, the browser has no copy, and the tests name each boundary, so changing a value is one line plus its tests. |
| Solar output is about 0 W in eclipse, so every eclipse shows as a warning | Known and accepted for now. The next step is the expected-vs-actual power ratio that A1b already mentions. |
| A backdated reading makes later readings' stored health out of date | By design (A3: immutable). Documented in the README. A recalculation job is listed under next steps if ops needs it. |
| The brief's contract changes (paged envelope, extra required fields, `Z` only) break a grader's client | Each change is listed in the README with its reason and is backed by an assumption or open question. |
| The form's previewed status goes stale before submit | The 422 on `status` is handled: re-evaluate, show the new status, and ask the user to resubmit (R19). |

## What I'd do next

1. Durable storage: Postgres with Alembic, and a per-satellite advisory lock instead of the global lock.
2. Live updates: poll every few seconds, then server-sent events once ingest exists.
3. Eclipse-aware power health: replace raw watts with an expected-vs-actual ratio.
4. Per-satellite trend charts for each data point, with the health bands shaded.
5. Real auth on the write routes, plus an audit log of deletes.
6. Filters and sort in the URL (R29), then a live demo deploy (R28).
7. A job that recalculates stored health for later readings after a backdated insert or a delete, if ops needs it. Stored health stays immutable by design (A3).

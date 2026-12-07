# Satellite Telemetry Dashboard: Docs

## Explain your approach

Two documents cover the approach:

- [PRD](prd.md): the problem, users, requirements, non-goals and success criteria.
- [Design doc](design-doc.md): the architecture, data model, health evaluation, API, frontend, alternatives considered and trade-offs.

## Assumptions made

The assumptions and open questions are listed in the PRD under [Open Questions and Assumptions](prd.md#open-questions-and-assumptions).

## How to test the app

Run the whole app from the repo root, then open `http://localhost:8080`:

```bash
docker compose up --build
```

Run the automated tests with `uv run pytest` from `backend/` and `pnpm test` from `frontend/`.

Setup, lint commands and details are in the [project README](../README.md#tests-and-lint).

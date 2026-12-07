FROM python:3.13.18-slim

# uv from its official image, pinned to the version used locally (`uv --version`).
COPY --from=ghcr.io/astral-sh/uv:0.13.10 /uv /uvx /bin/

WORKDIR /app

# Dependencies first, so code changes don't reinstall them.
COPY pyproject.toml uv.lock ./
RUN uv sync --frozen --no-dev --no-install-project

COPY app ./app
ENV PATH="/app/.venv/bin:$PATH"

EXPOSE 8000
# One worker on purpose: each process would get its own in-memory database
# and the data would split between them.
CMD ["fastapi", "run", "--workers", "1", "--port", "8000"]
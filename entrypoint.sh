#!/bin/sh
set -eu

cd /app/backend
alembic upgrade head

WORKERS="${UVICORN_WORKERS:-2}"
exec uvicorn app.main:app --host 0.0.0.0 --port 8000 --workers "${WORKERS}" --proxy-headers --forwarded-allow-ips="*"

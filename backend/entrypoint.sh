#!/bin/sh
set -e
alembic upgrade head
python -m app.cli bootstrap-admin --if-configured
if [ "${SEED_DEMO_DATA:-false}" = "true" ]; then
  python -m app.cli seed-demo
fi
exec uvicorn app.main:app --host 0.0.0.0 --port 8000

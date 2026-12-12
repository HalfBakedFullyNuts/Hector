#!/bin/sh
# Entrypoint for the Hector production container.
# Applies database migrations, then starts the ASGI server.

set -e

echo "Applying database migrations..."
alembic upgrade head

echo "Starting Hector..."
exec uvicorn hector.app:create_app --factory \
    --host 0.0.0.0 \
    --port "${HECTOR_PORT:-8000}" \
    --proxy-headers \
    --forwarded-allow-ips='*'

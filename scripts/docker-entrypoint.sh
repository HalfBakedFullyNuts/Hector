#!/bin/sh
# Entrypoint for the Hector production container.
# Applies database migrations, then starts the ASGI server.
# Keep this file with LF line endings (enforced by .gitattributes).

set -e

echo "Applying database migrations..."
alembic upgrade head

# Trust X-Forwarded-* only from loopback and private networks (the Caddy proxy).
# Override with HECTOR_FORWARDED_ALLOW_IPS (comma-separated IPs or CIDRs).
echo "Starting Hector..."
exec uvicorn hector.app:create_app --factory \
    --host 0.0.0.0 \
    --port "${HECTOR_PORT:-8000}" \
    --proxy-headers \
    --forwarded-allow-ips="${HECTOR_FORWARDED_ALLOW_IPS:-127.0.0.1,10.0.0.0/8,172.16.0.0/12,192.168.0.0/16}"
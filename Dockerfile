# syntax=docker/dockerfile:1

# ---------- Stage 1: build the React frontend ----------
FROM node:22-alpine AS frontend-builder

WORKDIR /frontend

COPY frontend/package*.json ./
RUN npm ci

COPY frontend/ ./
RUN VITE_API_BASE_URL="" npm run build

# ---------- Stage 2: production image ----------
FROM python:3.12-slim

# curl is needed for the container HEALTHCHECK
RUN apt-get update \
    && apt-get install -y --no-install-recommends curl \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

COPY pyproject.toml README.md ./
COPY src/ ./src/
RUN pip install --no-cache-dir .

COPY migrations/ ./migrations/
COPY alembic.ini ./
COPY scripts/docker-entrypoint.sh ./scripts/docker-entrypoint.sh

# Built SPA from stage 1
COPY --from=frontend-builder /frontend/dist ./frontend_dist

# Non-root runtime user; owns the media upload directory.
# sed strips CRLF in case the script was checked out on Windows without .gitattributes.
RUN useradd --create-home --shell /usr/sbin/nologin hector \
    && mkdir -p /app/media \
    && chown -R hector:hector /app/media \
    && sed -i 's/\r$//' /app/scripts/docker-entrypoint.sh \
    && chmod +x /app/scripts/docker-entrypoint.sh

USER hector

ENV HECTOR_FRONTEND_DIST_DIR=/app/frontend_dist \
    HECTOR_MEDIA_DIR=/app/media

EXPOSE 8000

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
    CMD curl -fsS http://127.0.0.1:8000/health || exit 1

ENTRYPOINT ["/app/scripts/docker-entrypoint.sh"]

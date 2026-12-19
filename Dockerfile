# Stage 1: Build Frontend SPA con límite seguro de RAM para VPS de 1.8 GiB
FROM node:22-alpine AS frontend-builder
WORKDIR /build/frontend
ENV NODE_OPTIONS=--max-old-space-size=512
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run build

# Stage 2: Runtime ligero Python 3.12 (uid 1000 compatible con usuario deploy del VPS)
FROM python:3.12-slim AS runtime
ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    FRONTEND_DIST_DIR=/app/frontend_dist \
    DATABASE_URL=sqlite:////app/data/storybook.db

RUN groupadd --gid 1000 deploy \
    && useradd --uid 1000 --gid 1000 --create-home --shell /bin/sh deploy

WORKDIR /app
COPY backend/pyproject.toml /app/backend/pyproject.toml
COPY backend/app /app/backend/app
COPY backend/alembic.ini /app/backend/alembic.ini
COPY backend/alembic /app/backend/alembic
COPY backend/scripts /app/backend/scripts
COPY entrypoint.sh /app/entrypoint.sh
COPY --from=frontend-builder /build/frontend/dist /app/frontend_dist

RUN pip install --no-cache-dir /app/backend \
    && mkdir -p /app/data \
    && chmod +x /app/entrypoint.sh \
    && chown -R 1000:1000 /app

USER 1000:1000
EXPOSE 8000
ENTRYPOINT ["/app/entrypoint.sh"]

# syntax=docker/dockerfile:1

# ---- Build the React frontend ------------------------------------------------
FROM node:22-alpine AS web

WORKDIR /app/frontend
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run build

# ---- Runtime -----------------------------------------------------------------
FROM python:3.12-slim AS runtime

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1

WORKDIR /app

COPY requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt

COPY scripts/ ./scripts/
COPY data/ ./data/
COPY --from=web /app/frontend/dist ./frontend/dist
COPY --from=web /app/frontend/public ./frontend/public

EXPOSE 8000

CMD ["python", "scripts/server.py", "--host", "0.0.0.0", "--port", "8000"]

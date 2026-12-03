FROM python:3.12-slim AS base
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 PIP_NO_CACHE_DIR=1 PIP_DISABLE_PIP_VERSION_CHECK=1
WORKDIR /app
COPY backend/requirements.txt ./
RUN pip install -r requirements.txt

FROM base AS test
COPY backend/requirements-dev.txt ./
RUN pip install -r requirements-dev.txt
COPY backend/ ./
COPY data/ ./data/
CMD ["pytest", "-q"]

FROM base AS runtime
RUN useradd --system --uid 10001 app
COPY backend/app ./app
COPY backend/migrations ./migrations
COPY backend/alembic.ini backend/entrypoint.sh ./
COPY data/ ./data/
USER app
EXPOSE 8000
ENTRYPOINT ["sh", "./entrypoint.sh"]

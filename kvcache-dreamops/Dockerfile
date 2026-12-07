FROM python:3.11-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
  PYTHONUNBUFFERED=1 \
  KVCACHE_WORKSPACE_DIR=/app

WORKDIR /app
COPY requirements.txt ./
RUN pip install --no-cache-dir --disable-pip-version-check -r requirements.txt \
  && useradd --system --uid 10001 --create-home --shell /usr/sbin/nologin app \
  && install -d -o app -g app /app/runtime_data

COPY --chown=app:app kvcache_dreamops/ ./kvcache_dreamops/

USER app
EXPOSE 18080
CMD ["uvicorn", "kvcache_dreamops.api.server:app", "--host", "0.0.0.0", "--port", "18080"]

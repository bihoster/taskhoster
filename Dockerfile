FROM node:24-slim AS frontend
WORKDIR /build
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend/ ./
ARG APP_VERSION=dev
RUN VITE_APP_VERSION="$APP_VERSION" npm run build

FROM python:3.14-slim
WORKDIR /app
COPY backend/requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY backend/app ./app
COPY --from=frontend /build/dist ./static
# Roda sem privilegio; o volume de dados nasce com este dono
RUN useradd --system --uid 10001 --no-create-home app && mkdir /data && chown app /data && chmod 700 /data
USER app
ENV DATA_DIR=/data STATIC_DIR=/app/static PYTHONDONTWRITEBYTECODE=1
VOLUME /data
EXPOSE 8000
HEALTHCHECK --interval=15s --timeout=3s --retries=5 CMD ["python", "-c", "import urllib.request; urllib.request.urlopen('http://localhost:8000/api/health')"]
# Um processo so: os limites de tentativas e a trava do primeiro administrador ficam na memoria
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000", "--workers", "1"]

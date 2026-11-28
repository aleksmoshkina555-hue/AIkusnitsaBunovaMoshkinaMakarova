FROM node:22-alpine AS frontend

WORKDIR /frontend
COPY web/frontend/package.json web/frontend/package-lock.json ./
RUN npm ci
COPY web/frontend/ ./
RUN npm run build

FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1

WORKDIR /app
RUN apt-get update \
    && apt-get install -y --no-install-recommends tzdata \
    && rm -rf /var/lib/apt/lists/*
COPY requirements.txt ./
COPY web/requirements.txt ./web/requirements.txt
RUN pip install --no-cache-dir -r web/requirements.txt
COPY . .
COPY --from=frontend /frontend/dist /app/web/frontend/dist

WORKDIR /app/web/backend
EXPOSE 8000

CMD ["sh", "-c", "python manage.py migrate --noinput && python manage.py import_legacy && exec waitress-serve --listen=0.0.0.0:8000 --threads=8 konsultant.wsgi:application"]

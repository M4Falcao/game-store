FROM python:3.11-slim

WORKDIR /app

RUN pip install --no-cache-dir \
    "fastapi>=0.115.0" \
    "uvicorn[standard]>=0.32.0" \
    "sqlalchemy[asyncio]>=2.0.35" \
    "aiosqlite>=0.20.0" \
    "websockets>=13.0" \
    "pydantic>=2.9.0" \
    "qrcode>=8.0" \
    pillow

COPY backend ./backend
COPY frontend ./frontend

# O banco SQLite fica em /data, que deve ser um volume persistente no serviço de hospedagem
ENV GAME_STORE_DB_URL=sqlite+aiosqlite:////data/game_store.db
RUN mkdir -p /data

ENV PORT=8000
EXPOSE 8000

CMD ["sh", "-c", "uvicorn backend.main:app --host 0.0.0.0 --port ${PORT}"]

# KajKhoj Dhaka — Local Work Discovery Platform (SDG 8)

Monorepo foundation (**Patch 1 of 8**) for KajKhoj Dhaka, a local work discovery platform aligned with SDG 8 (Decent Work and Economic Growth), launching in Dhaka, Bangladesh (currency: BDT `৳`).

## Prerequisites

- Local PostgreSQL running and reachable using the credentials in the single root `.env` file
- Python 3.13+ (or `uv`)
- Node.js 20+ and `npm`

## Environment Configuration

This project uses a **single root `.env` file** at the repository root. Do not create separate `.env` files inside `backend/` or `frontend/`.

See [`.env.example`](./.env.example) for the required variable names (`DATABASE_HOSTNAME`, `DATABASE_PORT`, `DATABASE_USERNAME`, `DATABASE_PASSWORD`, `DATABASE_NAME`, `SECRET_KEY`, `ALGORITHM`, `ACCESS_TOKEN_EXPIRE_MINUTES`).

## Backend Setup (FastAPI + SQLAlchemy Async + Alembic)

```bash
cd backend
uv venv .venv
source .venv/bin/activate
uv pip install -r requirements.txt

# Apply database migrations to local PostgreSQL
alembic upgrade head

# Seed 44 Dhaka areas, 5 sample Worker Hubs, 6 sample Job Posts, and 1 seed user (idempotent)
python -m app.db.seed

# Run the development API server
uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

Verify the API & database health check:

```bash
curl http://127.0.0.1:8000/api/health
# {"status":"ok","database":"connected","env":"development"}
```

## Frontend Setup (React + Vite + TypeScript + Tailwind CSS + Zustand)

```bash
cd frontend
npm install

# Run the Vite dev server (proxies /api -> http://127.0.0.1:8000)
npm run dev

# Type-check and build for production
npm run build
```

Vite loads `VITE_*` variables from the single root `.env` via `envDir: '..'`, keeping backend secrets strictly server-side.

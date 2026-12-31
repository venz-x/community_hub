# KajKhoj Dhaka — Local Work & Worker Hubs Platform (SDG 8)

**KajKhoj Dhaka** is a location-first local work discovery platform for **Dhaka, Bangladesh** (currency: BDT `৳`), aligned with **UN SDG 8 — Decent Work and Economic Growth**. It connects people who need everyday local work done with individual workers and verified **Worker Hubs** (**Local Worker Groups**) across 44 Dhaka neighborhoods.

### Explicit Non-Goals (Scope Boundaries)
- **No maps or GPS tracking** — discovery is area-first using searchable Dhaka neighborhoods and optional text landmarks.
- **No in-app payments, wallets, or escrow** — wages and work agreements happen directly offline between both sides.
- **No real-time chat or messaging inbox** — communication uses direct Call / SMS / WhatsApp handoffs with strict privacy masking.
- **No email verification, SMTP mailer, or password reset flows** — email/password accounts activate immediately with `role="user"`, alongside optional Google Sign-In.

---

## Tech Stack

- **Backend:** FastAPI, SQLAlchemy 2.x (async), `asyncpg`, Alembic, PostgreSQL, Pydantic v2, `google-auth`, PyJWT
- **Frontend:** React 19, TypeScript, Vite 6, Tailwind CSS v4 (`@tailwindcss/vite`), Zustand v5, React Router v7, `@react-oauth/google`
- **Testing:** `pytest` + `pytest-asyncio` + `httpx` (backend); `vitest` + Testing Library + `jsdom` (frontend)
- **Design System:** Centralized Tailwind v4 `@theme` tokens live in [`frontend/src/index.css`](./frontend/src/index.css). Static reference mockups live in `frontend/design/` and are strictly excluded from `src/`, `public/`, and production builds (`frontend/dist/`).

---

## Environment Configuration (Single Root `.env`)

This repository uses **one `.env` file at the project root**. Do not create additional `.env` files inside `backend/` or `frontend/`.

1. Copy [`.env.example`](./.env.example) to `.env` at the repository root and fill in your local PostgreSQL credentials and secrets.
2. Backend reads `.env` via `pydantic-settings`; Vite reads only `VITE_*` variables from the root `.env` via `envDir: '..'`, keeping backend secrets strictly server-side.
3. **Google OAuth local setup:**
   - Create a Web Application OAuth Client ID in Google Cloud Console.
   - Add `http://localhost:5173` (and `http://127.0.0.1:5173` if used) to **Authorized JavaScript origins**.
   - Set both `GOOGLE_CLIENT_ID` and `VITE_GOOGLE_CLIENT_ID` in the root `.env` to that Client ID.
   - Optionally set `ADMIN_EMAILS` (comma-separated emails promoted to `admin` on sign-in) and `RESTRICT_TO_GMAIL_DOMAIN=false`.

---

## Local Setup & Running

### Prerequisites
- Local PostgreSQL running and reachable with the credentials in root `.env`
- Python 3.13+ (or `uv`)
- Node.js 20+ and `npm`

### 1. Backend (FastAPI + PostgreSQL + Seed)

```bash
cd backend
uv venv .venv
source .venv/bin/activate
uv pip install -r requirements.txt

# Apply database migrations to local PostgreSQL
alembic upgrade head

# Seed 44 Dhaka areas, 5 sample Worker Hubs, 6 sample Job Posts, and 1 seed user (idempotent)
python -m app.db.seed

# Start FastAPI dev server
uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

### 2. Frontend (Vite Dev Server)

```bash
cd frontend
npm install

# Start Vite dev server on http://localhost:5173
# Proxies /api and /s/ -> http://127.0.0.1:8000 (leaving /src/* served by Vite)
npm run dev
```

Verify health through Vite:

```bash
curl http://localhost:5173/api/health
# {"status":"ok","database":"connected","env":"development"}
```

---

## Tests & Production Build

```bash
# Backend integration & unit tests (rolled back cleanly via DB savepoints)
cd backend
.venv/bin/pytest -v

# Frontend unit & component tests
cd frontend
npm test

# TypeScript check + production bundle
cd frontend
npm run build
```

---

## Routes & Architecture Overview

### Frontend Routes
- `/` — Location-first Dhaka search & browse (`Job Posts` and `Worker Hubs` tabs, searchable `AreaPicker`, category/pay filters, URL-synced pagination)
- `/hubs/:hubId` — Worker Hub details, skills, coordinator contact (Call / SMS / WhatsApp), and issue reporting
- `/jobs/new` — Authenticated job posting form (BDT `৳` pay, negotiable toggle, BD phone validation, phone privacy toggle)
- `/jobs/:jobId` — Job details, privacy-masked contact, Open Graph share modal (`/s/jobs/:id`), worker replies & negotiable counter-offers, inline edit/fill/remove
- `/my-activity` — Authenticated dashboard for **My Job Posts** and **My Replies**
- `/admin` — Role-gated workspace: **Worker Hubs** & **Reports Queue** (`mod` + `admin`); **Users & Roles** & **Areas Manager** (`admin` only)

### Backend API & Share Preview Routes
- **Health & Auth:** `GET /api/health`, `POST /api/auth/register`, `POST /api/auth/login`, `POST /api/auth/google`, `POST /api/auth/logout`, `GET /api/auth/me`
- **Public / Discovery:** `GET /api/categories`, `GET /api/areas`, `GET /api/hubs`, `GET /api/hubs/{id}`, `GET /api/jobs`, `GET /api/jobs/{id}`, `GET /api/jobs/{id}/replies`
- **Authenticated User:** `POST/PATCH/DELETE /api/jobs`, `POST /api/jobs/{id}/fill`, `POST /api/jobs/{id}/replies`, `PATCH/DELETE /api/replies/{id}`, `GET /api/me/posts`, `GET /api/me/replies`, `POST /api/reports`
- **Moderation & Admin:** `POST/PATCH /api/hubs` (`mod`/`admin`), `GET/PATCH /api/admin/reports` (`mod`/`admin`), `GET/PATCH /api/admin/users/*` (`admin`), `POST/PATCH /api/areas` (`admin`)
- **Share Preview (Root-Mounted):** `GET /s/jobs/{job_id}` — returns server-rendered Open Graph HTML (`og:title`, `og:description`, strict CSP/nosniff/no-referrer headers, zero phone/email PII) and redirects browsers to the SPA job page. Local dev proxies `/s/` (with trailing slash) in [`frontend/vite.config.ts`](./frontend/vite.config.ts) so `/src/*` stays handled by Vite.

---

## Authentication, Roles & Privacy Model

- **Authentication methods:**
  - **Email & Password** (`POST /api/auth/register`, `POST /api/auth/login`): Passwords are hashed with Python stdlib `hashlib.scrypt`. Signups require no email verification, activate immediately, and are always assigned `role="user"` (never auto-promoted from `ADMIN_EMAILS`).
  - **Google OAuth** (`POST /api/auth/google`): Verified Google accounts are matched by immutable `google_sub` (never by mutable email) and may be auto-promoted to `admin` when listed in `ADMIN_EMAILS`.
  - **Account separation (`409 Conflict`):** Emails are unique case-insensitively across all accounts (`uq_users_email_lower`). Registering an email already used by a Google account—or signing in with Google using an email already owned by an email/password account—returns `HTTP 409` instead of merging accounts.
- **Roles (`user`, `mod`, `admin`):** Re-fetched fresh from PostgreSQL on every protected request so role changes and account suspensions take effect immediately. Neither `password_hash` nor `google_sub` is ever returned in API responses or share HTML. To promote a local email/password test account to `admin`, either use an existing admin in `/admin` or run `UPDATE users SET role = 'admin' WHERE lower(email) = 'you@example.com';` in PostgreSQL.
- **Session security:** Signed JWT stored exclusively in an `HttpOnly`, `SameSite=Lax` cookie (`kajkhoj_session`; `Secure` in production). No tokens are stored in `localStorage` or `sessionStorage`.
- **Phone privacy:**
  - Job poster phone numbers are hidden by default unless `show_phone_publicly` is enabled **and** the job is currently `open` (automatically masked once `filled`, `expired`, or `removed`, except for the author and staff).
  - Worker reply phone numbers are visible **only** to the parent job's author, the reply owner, and moderators/admins.
  - Share links (`/s/jobs/{id}`) and copyable share messages never include phone numbers, emails, or `google_sub`.
- **Offline agreement notice:** All wages, schedules, and work agreements happen directly between both sides offline.

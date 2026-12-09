# SmartAgri — AI-Powered Agribusiness Platform for Sri Lanka

**ML Service v9.0 · Main API v10.0** | Multi-role platform | AI Crop Recommendation | Farm Management | Marketplace | Trilingual

Full-stack web application for Sri Lankan agribusiness. Farmers get AI-driven crop recommendations and lifecycle guidance; land owners manage farms, crops, and cultivation sessions; traders access their own dashboard and marketplace; admins have full platform oversight.

**Live demo:** https://smartagri.centralindia.cloudapp.azure.com *(paused for now to save cloud credit, so it may not load; the whole stack also runs locally, see below)*

**Demo video:** [watch the walkthrough on LinkedIn](https://lnkd.in/p/g42mwwTA)

---

## Screenshots

**Home**

![SmartAgri home page](screenshots/home.jpg)

**AI crop recommendation** — top-3 crops with an explanation of why each was chosen

![Crop recommendation result with explainable AI breakdown](screenshots/crop-recommendation.jpg)

**Weather & farm advisory** — live conditions and a 7-day forecast for all 25 districts

![Weather forecast for a district](screenshots/weather.jpg)

**Marketplace** — crop and farm-supply listings with seller ratings

![Marketplace listings](screenshots/marketplace-landowner-browse.jpg)

**Land Owner dashboard** — farms, active crops, harvest alerts and weather advisories

![Land Owner dashboard](screenshots/landowner-dashboard.jpg)

**My Farms**

![My Farms page](screenshots/my-farms.jpg)

**Trader dashboard** — order pipeline and quick actions

![Trader dashboard](screenshots/trader-dashboard.jpg)

**Admin dashboard** — platform stats, user management, marketplace moderation and reports

![Admin dashboard](screenshots/admin-dashboard.jpg)

**More:** crop guidance, yield & price estimation, crop tracking, account settings, help & support, light/dark mode, Sinhala/Tamil/English, and every Land Owner, Trader and Admin page are in the **[full screenshot gallery](SCREENSHOTS.md)**.

---

## Quick Start

### First time

Install [uv](https://docs.astral.sh/uv/) and Node.js, create `backend/.env` (see below), then double-click **`setup.bat`**.
It installs Python 3.13 with the exact versions in `backend/uv.lock` into `backend/.venv`, and the frontend packages.
Run it again after pulling changes to the dependencies.

`setup.bat` also installs the commit checks (pre-commit): ruff, ESLint, Prettier, the backend layer rules, gitleaks, and a check that no value from your `.env` files is being committed. The first commit takes a few minutes while gitleaks is fetched. A check that rewrites a file stops the commit; stage the file again and commit. The frontend is also type-checked (`npm run typecheck` in `frontend/`). The API types in `frontend/src/types/` are generated from the backend and ML service; after changing a request or response model run `npm run gen:api` and commit the result. To keep the one-time reformat out of `git blame`, run once: `git config blame.ignoreRevsFile .git-blame-ignore-revs`.

### One command (recommended)

Double-click **`start-services.bat`** — checks that ports 8000/8001/5173 are free, starts the Docker database if `backend/.env` points at port 5434, opens three Command Prompt service windows, and polls each until ready. **`stop-services.bat`** stops them all (the database keeps its data). Do **not** run it as Administrator.

### Manual start (3 terminals)

**Terminal 1 — Main Backend (port 8000)**
```bash
cd backend
uv run alembic upgrade head       # first run only — creates DB tables
uv run uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload
# http://localhost:8000/docs
```

**Terminal 2 — ML / AI Service (port 8001)**
```bash
cd backend
uv run uvicorn ml_service.app:app --host 127.0.0.1 --port 8001 --reload
# http://localhost:8001/docs
```

**Terminal 3 — Frontend (port 5173)**
```bash
cd frontend
npm install
npm run dev
# http://localhost:5173
```

### Prerequisites

- Python 3.10+
- Node.js 22+
- PostgreSQL — database `smartagri` must exist before first run. Either install it yourself, or use the Docker one (same version as the live server): copy `.env.devdb.example` to `.env.devdb`, set a password, and point `DATABASE_URL` at `127.0.0.1:5434`

### Environment setup

Copy `backend/.env.example` to `backend/.env` and fill in the required values:

```
DATABASE_URL=postgresql://postgres:yourpassword@localhost:5432/smartagri
SECRET_KEY=your-random-secret-key
ALGORITHM=HS256
ACCESS_TOKEN_EXPIRE_MINUTES=30
SMARTAGRI_CORS_ORIGINS=http://localhost:5173
```

The admin account is created automatically on first startup. Set `ADMIN_EMAIL` and `ADMIN_PASSWORD` in your `.env` to choose its credentials (see `backend/.env.example`). Both are read only from `.env`: if either is not set, the admin account is not created.

### Tests

```bash
cd backend
uv run python -m pytest tests -v --cov=app --cov=ml_service
```

(`backend/tests/test_api.py` is the ML service's own suite — it requires the trained model `.pkl` files, which CI downloads from the `model-v1` release before running every test file; without them those tests fail. CI also sets `FAIL_ON_SKIP=1`, so any skipped test fails the run.)

---

## CI/CD

- **CI** (`.github/workflows/ci.yml`) runs on every push to any branch and on every pull request into `main`: lint, format, layer rules and a secret scan of the new commits, backend pytest suite, frontend vitest suite, a production `vite build`, and a Docker smoke test that starts the whole `docker-compose.yml` stack and registers and logs in a user through nginx (`.github/scripts/smoke.sh`).
- **CD** (`.github/workflows/cd.yml`) runs after CI passes on a push to `main` (i.e. after a PR merges), and never when CI fails: downloads the trained model from the GitHub Release named by `MODEL_RELEASE` in `cd.yml` (the `.pkl` files are git-ignored), then builds `backend/Dockerfile` and `frontend/Dockerfile` and publishes them to GitHub Container Registry, tagged `latest` and `sha-<commit>`. It stops at "image published" and does not deploy; the live Azure VM is updated by hand (see the live deployment note below).

Pull an image manually:
```bash
docker pull ghcr.io/ravindu08/smartagri-backend:latest
docker pull ghcr.io/ravindu08/smartagri-frontend:latest
```
(GHCR packages are private by default — the repo owner needs to make them public in the package settings, or you'll need `docker login ghcr.io` with a PAT that has `read:packages`.)

To run the whole stack locally via Docker instead of the manual/one-command dev flow above, see `docker-compose.yml`.

**Live deployment:** the CD pipeline above only publishes images — it doesn't deploy them anywhere automatically. The live site runs on a single Azure VM using `docker-compose.yml`.

---

## Architecture

| Layer | Port | Technologies |
|---|---|---|
| Main API | 8000 | Python · FastAPI · Uvicorn · SQLAlchemy · PostgreSQL · Alembic · JWT |
| ML / AI Service | 8001 | Python · FastAPI · Uvicorn · scikit-learn · XGBoost · NumPy · joblib |
| Frontend | 5173 | React 18 · React Router v7 · Vite 8 · Tailwind CSS · SWR |

---

## ML Prediction

Single mode — **Full Analysis**: N, P, K, Temperature, Rainfall, pH, Humidity + soil/zone/irrigation/season → ~90% Top-1 accuracy. (An earlier "Quick Predict" mode using only categorical inputs topped out at ~47% Top-1 and was retired — see DOCS.md §9 v9.0.)

---

## User Roles

| Role | Access | How created |
|---|---|---|
| **Admin** | Full platform oversight — users, farms, marketplace, reports, activity logs | Auto-created on startup |
| **Land Owner** | Farm CRUD, crop management, cultivation tracker, marketplace listings | Self-register at `/register` |
| **Trader** | Trader dashboard, marketplace browse & purchase requests, order tracking | Self-register at `/register` |
| **Dual role** | Users can hold both Land Owner and Trader roles simultaneously | Admin grants or self-register both |

---

## Features

**AI & Crop Tools**
- 41 Sri Lankan crops · 15 agro zones · 25 districts · 34 soil types
- RF + XGBoost soft-voting ensemble with temperature-scaled confidence
- Per-prediction explainable AI (XAI) via RF decision path traversal — no SHAP library
- Crop-specific planting calendar and outlier warnings (±3σ)
- Full crop lifecycle guide — growth stages, fertilisation schedule, disease & pest management, harvest guide
- Cultivation tracker — auto-generated task schedule, DB-persisted, task status tracking
- Weather & farm advisory — Open-Meteo live conditions + 7-day forecast for all 25 districts
- Yield & price calculator
- Prediction history (localStorage, last 10)

**Marketplace**
- Crop listings and agricultural product listings with images
- Purchase request negotiation with counter-offer messaging
- Order lifecycle: pending → confirmed → **payment (simulated checkout, demo mode)** → delivered → completed
- Transaction history panel
- Seller phone number shown on listings and orders
- 5-star rating and review system after completed orders
- Receipt PDF download once an order is paid

**Notifications**
- In-app notification bell with unread badge (auto-polls every 30 seconds)
- Notifications for new purchase requests and order status changes
- Email notifications via SMTP (configurable; disabled in dev — prints to console)

**Admin Dashboard**
- User management (view, suspend/unsuspend, role assignment, create accounts, delete)
- Resend email verification for unverified users
- Farm and cultivation oversight
- Activity feed and user feedback review
- Marketplace moderation (archive listings)
- Platform statistics and reports
- CSV export for users, orders, and activity log

**Auth & Security**
- Email verification required on registration (token emailed via SMTP)
- Forgot password / reset password flow (time-limited tokens, 1 hour expiry)
- JWT authentication (configurable token lifetime)
- Multi-role accounts with live role switching
- Account suspension by admin
- Dark mode / light mode (persisted in localStorage)
- Full trilingual UI: English / සිංහල / தமிழ்
- Responsive layout

**Email configuration (`backend/.env`)**

| Variable | Description |
|---|---|
| `EMAIL_ENABLED` | `false` = print links to console (dev), `true` = send via SMTP |
| `SMTP_HOST` | SMTP server (e.g. `smtp.gmail.com`) |
| `SMTP_PORT` | Usually `587` (STARTTLS) |
| `SMTP_USER` | SMTP login email |
| `SMTP_PASSWORD` | SMTP password / app password |
| `FRONTEND_URL` | Base URL for token links (e.g. `http://localhost:5173`) |

> **Dev tip:** leave `EMAIL_ENABLED=false`. Token links are printed to the backend console so you can test without a real email account.


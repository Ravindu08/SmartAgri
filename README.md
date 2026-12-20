# SmartAgri — AI-Powered Agribusiness Platform for Sri Lanka

**Version 3.0.0** | Multi-role platform | AI Crop Recommendation | Farm Management | Marketplace | Trilingual

Full-stack web application for Sri Lankan agribusiness. Farmers get AI-driven crop recommendations and lifecycle guidance; land owners manage farms, crops, and cultivation sessions; traders access their own dashboard and marketplace; admins have full platform oversight.

New in 3.0.0 (details in the [changelog](CHANGELOG.md)): [background jobs and alerts](#background-jobs-and-alerts), [live updates](#live-updates), [safer sign-in and privacy controls](#features), [optional monitoring](#monitoring) and a security and reliability audit (hashed codes, sign-in lock, enforced Content-Security-Policy, backups, [what was checked](docs/audit.md)).

**Live demo:** https://smartagri.centralindia.cloudapp.azure.com *(paused for now to save cloud credit, so it may not load; the server also still has the version before 3.0.0. The whole stack runs locally, see below)*

**Demo video:** [watch the walkthrough on LinkedIn](https://lnkd.in/p/g42mwwTA) *(recorded before 3.0.0, so it shows the earlier look)*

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

Double-click **`start-services.bat`** — checks that ports 8000/8001/5173 are free, starts the Docker database if `backend/.env` points at port 5434 (and Redis with the worker for e-mail and scheduled jobs if it sets `REDIS_URL=redis://127.0.0.1:6381/0`), opens three Command Prompt service windows, and polls each until ready. **`stop-services.bat`** stops them all (the database keeps its data). Do **not** run it as Administrator.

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

- [uv](https://docs.astral.sh/uv/), which installs Python 3.13 for the project
- Node.js 22+
- PostgreSQL 16, with a database called `smartagri`. The easiest way is the Docker one (needs Docker Desktop; same version as the server): copy `.env.devdb.example` to `.env.devdb`, set a password, and point `DATABASE_URL` at `127.0.0.1:5434`
- Optional: Redis (also from that Compose file) for the job queue and scheduled jobs

### Environment setup

Copy `backend/.env.example` to `backend/.env` and fill in the required values:

```
DATABASE_URL=postgresql://postgres:yourpassword@localhost:5432/smartagri
SECRET_KEY=your-random-secret-key
ALGORITHM=HS256
ACCESS_TOKEN_EXPIRE_MINUTES=15
SMARTAGRI_CORS_ORIGINS=http://localhost:5173
```

The admin account is created automatically on first startup. Set `ADMIN_EMAIL` and `ADMIN_PASSWORD` in your `.env` to choose its credentials (see `backend/.env.example`). Both are read only from `.env`: if either is not set, the admin account is not created.

### Tests

```bash
cd backend
uv run python -m pytest tests -v --cov=app --cov=ml_service
```

(`backend/tests/test_api.py` is the ML service's own suite — it requires the trained model `.pkl` files, which CI downloads from the `model-v1` release before running every test file; without them those tests fail. CI also sets `FAIL_ON_SKIP=1`, so any skipped test fails the run.)

CI fails when coverage drops below 89% for `app` (the API) or 84% for `ml_service`.

Frontend unit tests: `npm test` in `frontend/`. Browser tests (journeys for every role, a sweep of every page in
three languages and both themes, and a Lighthouse check): see `frontend/e2e/README.md`.

In CI on 2026-12-20: 482 backend, 102 frontend and 346 browser tests, 930 in all.

#### Lighthouse

The last browser test runs Google Lighthouse on the home page, the marketplace and the land owner and admin
dashboards, as a phone and as a desktop. An accessibility score under 90 fails it. Speed and best-practice scores are
only recorded (`frontend/test-results/lighthouse/scores.json`), because they depend on the machine.

On the Docker stack on a Windows laptop (2026-12-10), compared with [docs/baseline.md](docs/baseline.md):

| Page | Phone speed | Phone main content | Page size | Accessibility |
|---|---|---|---|---|
| Home | 47 → 82 | 21.7 s → 4.4 s | 3.8 MB → 0.6 MB | 93 → 100 |
| Marketplace | 31 → 72 | 22.6 s → 4.4 s | 5.0 MB → 0.5 MB | 96 → 100 |
| Land owner dashboard | 60 → 72 | 21.4 s → 4.5 s | 3.7 MB → 0.5 MB | 100 → 100 |
| Admin dashboard | 62 → 81 | 20.6 s → 4.2 s | 3.7 MB → 0.5 MB | 96 → 100 |

The two runs differ in more than the code: the baseline served the build with `vite preview`, without compression,
and included about 850 KB of scripts injected by the laptop's antivirus, which today's run blocks. So not all of the
gain comes from one change; the two background images were the largest part.

#### Load test

Run it only against the Docker stack on your own computer (it refuses other hosts):

```bash
cd backend
uv run locust -f loadtest/locustfile.py --headless -u 20 -r 5 -t 1m --host http://localhost
```

20 visitors browse the marketplace and ask for predictions for one minute. The run fails if a target is missed.

| Request | Target (95th percentile) | Measured 2026-12-10 |
|---|---|---|
| `POST /predict/full` (new input each time) | 800 ms | 360 ms |
| `GET /api/marketplace/listings` (50 listings) | 300 ms | 19 ms |
| Failed requests | under 1% | 0% |

With 100 visitors at once (2026-12-20, one ML process) listings stayed fast (95th percentile 63 ms) but predictions took
8.7 s and 14 connections dropped, so a busy day needs more ML workers than the one the stack starts.

The numbers are from a development laptop, not the 2-CPU server. The marketplace listing time also benefits from its
test listings having no photos.

---

## CI/CD

- **CI** (`.github/workflows/ci.yml`) runs on every push and on every pull request into `main`, in four jobs:
  - lint, format, layer rules, type check, up-to-date API types and a secret scan of the new commits;
  - backend tests on PostgreSQL and Redis, with a coverage floor;
  - frontend unit tests and a production build;
  - the whole `docker-compose.yml` stack: a smoke test, browser tests for every role (with Lighthouse) and an OWASP ZAP baseline scan.
- **CD** (`.github/workflows/cd.yml`) runs after CI passes on a push to `main` (i.e. after a PR merges), and never when CI fails: downloads the trained model from the GitHub Release named by `MODEL_RELEASE` in `cd.yml` (the `.pkl` files are git-ignored), then builds `backend/Dockerfile` and `frontend/Dockerfile` and publishes them to GitHub Container Registry, tagged `latest` and `sha-<commit>`. It stops at "image published" and does not deploy.

Pull an image manually:
```bash
docker pull ghcr.io/ravindu08/smartagri-backend:latest
docker pull ghcr.io/ravindu08/smartagri-frontend:latest
```
(GHCR packages are private by default — the repo owner needs to make them public in the package settings, or you'll need `docker login ghcr.io` with a PAT that has `read:packages`.)

---

## Infrastructure

The server is one Azure virtual machine that runs `docker-compose.yml`: nginx (HTTPS with a Let's Encrypt certificate), the two API services and PostgreSQL, and from 3.0.0 the worker and Redis. Uploaded photos, the database and Redis each have their own Docker volume. The virtual machine is paused and still has the version before 3.0.0.

Deploys are by hand, on the server:

```bash
git pull --ff-only
sudo docker compose up -d --build
```

To run the same stack on your own computer instead of the development flow above, use `docker compose up -d --build`.

`docker-compose.yml` reads `backend/.env.docker.example` (placeholders only, tracked) and then, if it exists, `backend/.env.docker` (not in git) for anything a server sets itself, such as the real `SECRET_KEY`. A server that used the old tracked `backend/.env.docker` has no change to make: after `git pull`, git removes that file, so create `backend/.env.docker` with the values the server needs, or keep using a compose override.

---

## Architecture

```mermaid
flowchart LR
    browser["Browser<br/>React app"] --> nginx
    nginx -->|"/auth /api /uploads /health<br/>/ws (live updates)"| api["Main API<br/>FastAPI :8000"]
    nginx -->|"/predict /guidance /cultivation<br/>/meta /weather"| ml["ML service<br/>FastAPI :8001"]
    api --> db[("PostgreSQL 16")]
    ml --> db
    api <-->|"queue, signals, limits"| redis[("Redis")]
    ml <-->|"caches, limits"| redis
    redis <--> worker["Worker and scheduler<br/>Celery"]
    worker --> db
    worker --> smtp["E-mail (SMTP)"]
    ml --> meteo["Open-Meteo weather"]
    worker --> meteo
```

nginx also serves the built React files. Redis is optional: without it the backend sends e-mail itself, keeps caches and limits in memory, and no scheduled jobs run.

| Layer | Port | Technologies |
|---|---|---|
| Main API | 8000 | Python 3.13 · FastAPI · SQLAlchemy · Alembic · PostgreSQL · JWT |
| ML service | 8001 | Python 3.13 · FastAPI · scikit-learn · XGBoost · NumPy · joblib |
| Worker | none | Celery with its scheduler · Redis |
| Frontend | 5173 in development, 80/443 behind nginx | React 18 · TypeScript (services and shared code) · React Router 7 · Vite 8 · Tailwind CSS · SWR |

Why the larger choices were made: [docs/adr/](docs/adr/).

---

## Background jobs and alerts

With Redis, one Celery worker sends the e-mail (retrying failures) and runs seven scheduled jobs, in Sri Lanka time:

| Job | When |
|---|---|
| Cancel week-old Pending orders | hourly |
| Clean up (due account deletions, expired codes, old notifications) | 02:30 |
| Farm weather alerts | 05:30 |
| Heavy-rain warning for the next hours | hourly |
| Warn before a Pending order is cancelled | every 15 minutes |
| Tomorrow's farm tasks by e-mail | 18:00 |
| Traders' summary of new listings | Monday 07:00 |

Each alert is sent once, and a Settings switch turns the alert e-mails off. **Admin > Scheduled jobs** shows when each job last ran and whether it succeeded. Setup: [DOCS.md](DOCS.md#redis-job-queue-caches-and-rate-limits-optional).

## Live updates

Notification bells, orders, the order-note dialog and the Scheduled jobs page change on screen as soon as something is saved. A WebSocket (`/ws`) sends a short signal saying what kind of thing changed, and the page then fetches it through the normal API. The socket is opened with a one-use ticket, so no token appears in a URL. Without a connection the pages poll as before. See [DOCS.md](DOCS.md#live-updates) and [ADR 0005](docs/adr/0005-live-updates-over-a-websocket.md).

## Monitoring

`/health` checks the database, and in Docker every service writes JSON log lines that share a request ID. Error tracking (Sentry) and metrics (Grafana Cloud, with a dashboard in `monitoring/`) are built in but stay off until their settings are filled in, and have not yet been run against real accounts. No tokens, e-mail addresses, phone numbers or form contents are logged or reported (the one exception is development with e-mail off, which prints the message it would have sent). The scheduler runs as its own `beat` service and `/health/jobs` goes 503 when the hourly job stops. Backups, restore and rollback: [docs/runbook.md](docs/runbook.md). See [DOCS.md](DOCS.md#health-error-tracking-logs-and-metrics) and [ADR 0006](docs/adr/0006-observability-without-private-data.md).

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
| **Dual role** | Users can hold both Land Owner and Trader roles simultaneously | Pick both when registering (an admin cannot change roles) |

---

## Features

**AI & Crop Tools**
- 41 Sri Lankan crops · 15 agro zones · 25 districts · 34 soil types
- RF + XGBoost soft-voting ensemble with temperature-scaled confidence
- Per-prediction explainable AI (XAI) via RF decision path traversal — no SHAP library
- Crop-specific planting calendar and outlier warnings (±3σ)
- Full crop lifecycle guide — growth stages, fertilisation schedule, disease & pest management, harvest guide
- Cultivation tracker — auto-generated task schedule, DB-persisted, task status tracking
- The Sinhala and Tamil crop guidance text has not been checked by a native speaker or a farming expert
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
- In-app notification bell with unread badge, updated live
- Notifications for new purchase requests and order status changes, plus weather, task and order alerts
- E-mails in the user's saved language (English, Sinhala or Tamil)
- Email notifications via SMTP (configurable; disabled in dev — prints to console)

**Admin Dashboard**
- User management (view, suspend/unsuspend, resend e-mail verification, delete); admins cannot create accounts or change roles
- Resend email verification for unverified users
- Farm and cultivation oversight
- Activity feed and user feedback review
- Marketplace moderation (archive listings)
- Platform statistics and reports
- CSV export for users, orders, activity log, farms and the harvest forecast
- Scheduled jobs page

**Auth & Security**
- Email verification required on registration (token emailed via SMTP)
- Forgot password / reset password flow (time-limited tokens, 1 hour expiry)
- JWT authentication: a 15-minute access token in memory and a rotating refresh token in an httpOnly cookie. Open the app on `localhost`, not `127.0.0.1`, so the cookie is sent
- Multi-role accounts with live role switching
- Account suspension by admin
- Passwords hashed with Argon2; sign-up codes and reset tokens are stored hashed, five wrong code tries drop the code, and ten wrong passwords lock an account for 15 minutes
- An enforced Content-Security-Policy and the other security headers, checked in CI by an OWASP ZAP baseline scan
- "Download my data", and account deletion with a 7-day wait to change your mind
- A privacy page in all three languages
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


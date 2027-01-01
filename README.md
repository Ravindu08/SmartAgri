# SmartAgri: AI-powered agribusiness platform for Sri Lanka

Farmers get three crop suggestions **with the reasons**, land owners manage farms and cultivation, traders buy through a marketplace, and admins oversee it all. English, සිංහල and தமிழ், light and dark.

**Version 3.0.0** ([changelog](CHANGELOG.md)) · built by a team of four · **[Demo video](https://lnkd.in/p/gjkBFh8F)** · **[Screenshot gallery](SCREENSHOTS.md)**

No live demo: the Azure server that hosted SmartAgri has been removed. The whole stack runs locally.

<table>
<tr>
<td width="50%" valign="top"><img src="screenshots/crop-recommendation.jpg" alt="Crop recommendation with its reasons" width="100%"></td>
<td width="50%" valign="top"><img src="screenshots/landowner-dashboard.jpg" alt="Land owner dashboard" width="100%"></td>
</tr>
<tr>
<td width="50%" valign="top"><img src="screenshots/weather.jpg" alt="Weather forecast for a district" width="100%"></td>
<td width="50%" valign="top"><img src="screenshots/marketplace-landowner-browse.jpg" alt="Marketplace listings" width="100%"></td>
</tr>
</table>

## Features

- **Crop advice:** 41 Sri Lankan crops, 25 districts, 15 agro zones and 34 soil types; about **90% top-1 accuracy**
- **Explainable:** each suggestion shows which soil and weather values mattered
- **Farming:** growth guides, cultivation tracker with task schedule, 7-day weather, yield and price calculator
- **Marketplace:** crop and product listings, counter-offers, order tracking, ratings, PDF receipts (**payments are simulated**)
- **Alerts:** in-app and e-mail notifications, live updates, weather warnings and task reminders
- **Admin:** users, farms, marketplace moderation, feedback, reports, CSV export, scheduled jobs
- **Security and privacy:** e-mail verification, Argon2, rotating refresh tokens, sign-in lock, Content-Security-Policy, "Download my data", account deletion ([audit](docs/audit.md))

The Sinhala and Tamil crop guidance has not been checked by a native speaker or a farming expert.

## Tech

| Layer | Technologies |
|---|---|
| Frontend (port 5173) | React 19, TypeScript (services and shared code), React Router 8, Vite 8, Tailwind CSS, SWR |
| Main API (port 8000) | Python 3.13, FastAPI, SQLAlchemy, Alembic, JWT |
| ML service (port 8001) | FastAPI, scikit-learn, XGBoost (soft-voting with Random Forest), NumPy |
| Data and jobs | PostgreSQL 16, Redis, Celery |
| Delivery | Docker Compose, nginx, GitHub Actions |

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

- **Redis is optional.** Without it the API sends e-mail itself, limits live in memory and no scheduled jobs run.
- **Monitoring** (Sentry, Grafana Cloud) is built in but off until configured, and has not been run against real accounts.
- Decisions: [docs/adr/](docs/adr/) · Backups and rollback: [docs/runbook.md](docs/runbook.md) · Everything else: [DOCS.md](DOCS.md)

## Quick start

**Needs:** [uv](https://docs.astral.sh/uv/), Node.js 22+, and PostgreSQL 16 with a `smartagri` database. For the Docker database, copy `.env.devdb.example` to `.env.devdb`, set a password and point `DATABASE_URL` at `127.0.0.1:5434`.

1. Copy `backend/.env.example` to `backend/.env` and fill it in. The admin account is created on first start only if `ADMIN_EMAIL` and `ADMIN_PASSWORD` are both set.
2. Run **`setup.bat`** (installs the packages and commit checks).
3. Run **`start-services.bat`** (not as Administrator), then open `http://localhost:5173`. Stop with `stop-services.bat`.

With `EMAIL_ENABLED=false`, e-mail links are printed in the backend console.

<details>
<summary>Start by hand instead</summary>

```bash
# Terminal 1: main API
cd backend
uv run alembic upgrade head        # first run only
uv run uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload

# Terminal 2: ML service
cd backend
uv run uvicorn ml_service.app:app --host 127.0.0.1 --port 8001 --reload

# Terminal 3: frontend
cd frontend
npm install
npm run dev
```

</details>

After changing a request or response model, run `npm run gen:api` in `frontend/` and commit the result.

## Tests

```bash
cd backend && uv run python -m pytest tests -v --cov=app --cov=ml_service
cd frontend && npm test
```

**981 tests** in CI: 526 backend, 106 frontend and 349 browser (every role, and every page in three languages and both themes). See [frontend/e2e/README.md](frontend/e2e/README.md).

- CI fails below 89% coverage for the API or 84% for the ML service. The ML tests need the model files from the `model-v1` release.
- **Lighthouse** (2026-12-10, Docker on a laptop): home page phone speed 47 → 82, page size 3.8 MB → 0.6 MB, accessibility 100. The [baseline](docs/baseline.md) run had no compression and extra antivirus scripts, so not all of the gain is from code.
- **Load** (same day, 20 visitors): predictions 360 ms (target 800) and listings 19 ms (target 300) at the 95th percentile, no failures (target under 1%). At 100 visitors (2026-12-20) predictions took 8.7 s and 14 connections dropped, so a busy day needs more ML workers.

Load test, against your own Docker stack only:

```bash
cd backend && uv run locust -f loadtest/locustfile.py --headless -u 20 -r 5 -t 1m --host http://localhost
```

## CI, CD and running the stack

- **CI** (every push and pull request into `main`): lint and secret scan, backend tests, frontend build, and the full Docker stack with browser tests and an OWASP ZAP scan.
- **CD** (after CI passes on `main`): publishes both images to GitHub Container Registry. It does not deploy.
- **Whole stack:** `docker compose up -d --build`. On a server, `git pull --ff-only` first; real secrets go in `backend/.env.docker` (not in git).

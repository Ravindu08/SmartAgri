# SmartAgri — Complete Project Documentation

**Version 3.0.0** | AI-Powered Agribusiness Platform for Sri Lanka

---

## Table of Contents

1. [What This Project Is](#1-what-this-project-is)
2. [Technology Stack](#2-technology-stack)
3. [Project Structure](#3-project-structure)
4. [How to Run](#4-how-to-run)
5. [Machine Learning Pipeline](#5-machine-learning-pipeline)
6. [Backend Architecture](#6-backend-architecture)
7. [Frontend Architecture](#7-frontend-architecture)
8. [API Reference](#8-api-reference)
9. [Project Evolution](#9-project-evolution)
10. [Design Decisions](#10-design-decisions)

---

## 1. What This Project Is

SmartAgri is an AI-powered agribusiness platform built for Sri Lanka. It has two distinct halves that work together:

**ML Tools (port 8001):** A farmer enters their soil and climate data and the system recommends the best crop with a full explanation of why — using a trained Random Forest + XGBoost ensemble. Supporting tools include a crop lifecycle guide, a cultivation task tracker, a weather advisory, and a yield/price calculator. Everything works in English, Sinhala (සිංහල), and Tamil (தமிழ்).

**Platform (port 8000):** A multi-role web platform where land owners manage their farms, registered crops, and cultivation sessions in a persistent database. Traders and admins get role-specific dashboards. JWT authentication controls access; all platform data lives in PostgreSQL.

**The problem it solves:** Sri Lanka has 34 commonly grown crops, 15 agro-climatic zones, 25 districts, and 34 soil types. Smallholder farmers without access to agricultural extension services need decision support — both for choosing what to grow and for managing an active growing season.

---

## 2. Technology Stack

### ML Service — Runtime (`pyproject.toml`, port 8001)

| Technology | Version | What it does in this project |
|---|---|---|
| **Python** | 3.13 | Language the entire backend runs in |
| **FastAPI** | 0.136.1 | Web framework for all ML API endpoints |
| **Uvicorn** | 0.50.0 | ASGI server — runs FastAPI on port 8001 |
| **Pydantic** | 2.13.3 | Request validation — pH must be 3–10, Season must be Maha/Yala/Year-round, etc. |
| **scikit-learn** | 1.8.0 | `RandomForestClassifier`, `VotingClassifier`, `LabelEncoder`, `GridSearchCV` |
| **XGBoost** | 3.2.0 | Second model in the ensemble; sequential boosting covers RF's weaknesses |
| **joblib** | 1.5.3 | Saves and loads trained models as `.pkl` files |
| **NumPy** | 2.4.4 | Array operations, input vector construction, XAI impurity math |
| **httpx** | 0.27.0 | HTTP client for calling Open-Meteo forecast and archive APIs |
| **python-dotenv** | 1.2.2 | Loads `backend/.env` for both services |

### Main API — Runtime (`pyproject.toml`, port 8000)

| Technology | Version | What it does in this project |
|---|---|---|
| **FastAPI** | 0.136.1 | Web framework — auth, farms, crops routes |
| **Uvicorn** | 0.50.0 | ASGI server — runs the main API on port 8000 |
| **SQLAlchemy** | 2.0.49 | ORM — `User`, `Farm`, `Crop`, `CultivationSession`, `CultivationTask` models |
| **psycopg2-binary** | 2.9.12 | PostgreSQL driver |
| **Alembic** | 1.18.4 | Database schema migrations |
| **PyJWT** | 2.15.1 | JWT creation and verification |
| **pwdlib** | 0.4.2 | Password hashing (Argon2) |
| **pydantic-settings** | ≥2.4.0 | Settings management |
| **email-validator** | 2.3.0 | Email field validation in Pydantic schemas |
| **Celery** and **Redis** | see `uv.lock` | Optional job queue, scheduled jobs, caches, rate limits and live-update signals |
| **pyotp** and **cryptography** | see `uv.lock` | Admin authenticator-app codes, with the secret stored encrypted |
| **sentry-sdk** and **prometheus-fastapi-instrumentator** | see `uv.lock` | Optional error tracking and metrics (both services) |

### Backend — Dev & Training Only (`pyproject.toml`, group `dev`)

| Technology | What it does |
|---|---|
| **pandas** | Reads the training CSV and does feature engineering — only used in training scripts |
| **pytest** | Test runner for `backend/tests/` |
| **ruff**, **import-linter** | Lint, format and layer rules |
| **Locust** | Load test (`backend/loadtest/`) |

### Frontend

| Technology | Version | What it does in this project |
|---|---|---|
| **React** | 18.3.1 | UI framework — component tree, state management |
| **React DOM** | 18.3.1 | Renders React to the browser |
| **React Router** | 7.18.4 | Client-side routing — 30+ routes across public, auth, ML-tool, landowner, trader, and admin pages |
| **SWR** | ≥2.4.1 | Data-fetching hooks used in selected components |
| **lucide-react** | ≥1.21.0 | Icon library |
| **TypeScript** | 5.9.3 | Services, utilities and context, with API types generated from the backend |
| **Playwright**, **Vitest** | see `package-lock.json` | Browser tests and unit tests |
| **Vite** | 8.3.2 | Build tool and dev server — proxies `/auth`, `/api` to port 8000 and ML routes to port 8001 |

**Notable: no external UI component library, no state management library.** All components are hand-written. Tailwind CSS is installed as a dev dependency but styles are primarily plain CSS with variables in `globals.css`.

---

## 3. Project Structure

```
SmartAgri/
├── .gitignore
├── README.md
├── DOCS.md
├── start-services.bat                  # One-click launcher — starts all 3 services
├── stop-services.bat                   # Kills all 3 service processes
├── setup.bat                           # Installs both sets of packages and the commit checks
├── docker-compose.yml                  # The server's stack
├── docker-compose.dev-db.yml           # Local PostgreSQL, Redis and worker
├── monitoring/                         # Grafana Alloy settings and dashboard
├── scripts/                            # Commit checks and OpenAPI export
├── _run_backend.bat                    # Starts main API (port 8000) only
├── _run_frontend.bat                   # Starts frontend only
├── _run_ml.bat                         # Starts ML service (port 8001) only
│
├── docs/                               # Project reference documents
│   ├── adr/                            # Decision records
│   ├── audit.md, baseline.md, glossary.md
│   └── Zone.txt                        # Agro-zone for each district
│
├── backend/
│   ├── pyproject.toml                  # Dependencies (both services, plus the dev group)
│   ├── uv.lock                         # Exact versions; setup.bat installs these
│   ├── .env                            # Active environment variables (git-ignored)
│   ├── .env.example                    # Template
│   ├── alembic.ini                     # Alembic configuration
│   │
│   ├── alembic/
│   │   └── versions/                   # Migrations (applied automatically on startup)
│   │
│   ├── datasets/
│   │   ├── merged_all_crops_clean.csv  # Training dataset: 17,768 rows, 34 crops
│   │   └── standardize_dataset.py      # Reproducible cleaning script
│   │
│   ├── ai_models/
│   │   └── training/
│   │       ├── train_full_model.py
│   │       ├── generate_guidance.py
│   │       └── models/                 # Generated by training (git-ignored)
│   │           ├── crop_info.json
│   │           ├── crop_guidance.json
│   │           ├── crop_model_full.pkl
│   │           ├── label_encoder_full.pkl
│   │           └── model_info_full.pkl
│   │   # Note: the "Quick Predict" simplified model (train_simplified_model.py) was
│   │   # removed 2026-07-14 — see §5a "Retired: Simplified Model" for why.
│   │
│   ├── ml_service/
│   │   ├── app.py                      # ML FastAPI app (port 8001): setup, /health, /meta
│   │   ├── schemas.py, cache.py, config.py, auth.py
│   │   ├── predict/                    # Model loading, /predict/full, explanations
│   │   ├── guidance/                   # Crop guidance and its translations
│   │   ├── cultivation/                # Cultivation tracker
│   │   └── weather/                    # Open-Meteo weather and farming advice
│   │
│   ├── app/                            # Main FastAPI app (port 8000)
│   │   ├── main.py                     # App factory, CORS, lifespan, router registration
│   │   ├── api/
│   │   │   └── auth.py                 # /auth/* endpoints (register, sign-in, MFA, refresh, me, export, delete)
│   │   ├── routers/
│   │   │   ├── farm.py                 # /api/farms/* endpoints
│   │   │   ├── crop.py                 # /api/* crop endpoints
│   │   │   ├── marketplace.py          # /api/marketplace/* endpoints (listings, orders, negotiation)
│   │   │   ├── notifications.py        # /api/notifications/* endpoints
│   │   │   ├── ratings.py              # /api/ratings/* endpoints
│   │   │   ├── payments.py             # Simulated checkout endpoint (no real gateway)
│   │   │   └── admin.py                # /api/admin/* endpoints
│   │   │                               # also contact.py, live.py (/ws), csp.py, error_reports.py
│   │   ├── models/
│   │   │   ├── user.py                 # User (roles JSON, is_suspended, is_verified, email tokens)
│   │   │   ├── farm.py                 # Farm
│   │   │   ├── crop.py                 # Crop (with relationship to Farm)
│   │   │   ├── cultivation.py          # CultivationSession, CultivationTask
│   │   │   ├── marketplace.py          # MarketplaceListing, MarketplaceOrder, MarketplaceNegotiationMessage
│   │   │   ├── notification.py         # Notification
│   │   │   ├── rating.py               # Rating
│   │   │   ├── payment.py              # Payment (simulated checkout attempts)
│   │   │   └── activity.py             # UserActivity, Feedback
│   │   │                               # also refresh_token.py, admin_mfa.py, alert.py, job_run.py
│   │   ├── schemas/
│   │   │   ├── auth.py                 # UserRegister, UserLogin, AuthResponse
│   │   │   ├── user.py                 # UserRead, UserUpdate, PasswordChange
│   │   │   ├── farm.py                 # FarmCreate, FarmRead, FarmUpdate
│   │   │   ├── crop.py                 # CropCreate, CropRead, CropUpdate
│   │   │   ├── marketplace.py          # MarketplaceListingRead, MarketplaceOrderRead, etc.
│   │   │   └── payment.py              # PaymentInitResponse, PaymentStatusRead
│   │   ├── services/
│   │   │   ├── auth.py                 # User CRUD, ensure_admin_user, role→redirect map
│   │   │   ├── farm_service.py         # Farm CRUD
│   │   │   ├── crop_service.py         # Crop CRUD
│   │   │   ├── marketplace_service.py  # Listing/order CRUD, order status state machine
│   │   │   ├── notification_service.py # create_notification
│   │   │   ├── email.py                # SMTP sending (console fallback in dev)
│   │   │   └── payment_service.py      # simulate_payment() — no real gateway wired up
│   │   │                               # also refresh_tokens, mfa, account_deletion, data_export,
│   │   │                               # alerts, cleanup, jobs, email_queue, live_events
│   │   ├── tasks/                      # Celery tasks (e-mail, order expiry, clean-up, alerts)
│   │   ├── core/
│   │   │   ├── security.py             # JWT creation/verification, password hashing
│   │   │   ├── deps.py                 # get_db, get_current_user, get_current_land_owner, get_current_trader
│   │   │   └── limiter.py              # slowapi rate limiter instance
│   │   │                               # also celery_app, cors, live, metrics, observability
│   │   └── db/
│   │       └── database.py             # SQLAlchemy engine, SessionLocal, Base
│   │
│   ├── loadtest/                       # Locust load test
│   ├── scripts/                        # reset_admin_mfa.py, move_photos_to_files.py
│   └── tests/                          # pytest, all run in CI (test_api.py needs the model files)
│
└── frontend/
    ├── index.html
    ├── package.json
    ├── vite.config.js                  # Vite config + proxy rules (port 8000 and 8001)
    ├── .env.local                      # Active env vars (git-ignored)
    ├── .env.example
    │
    ├── public/
    │   └── favicon.svg
    │
    └── src/
        ├── main.jsx                    # React entry point
        ├── App.jsx                     # Router tree — all routes defined here
        ├── styles.css                  # Page and component styles
        │
        ├── context/
        │   └── AppContext.tsx          # Global state: lang, weather, theme (dark/light)
        │
        ├── components/                 # Shared UI components
        │   ├── AppLayout.jsx           # Navbar + Outlet for all public/ML pages
        │   ├── LandOwnerLayout.jsx     # Sidebar + Outlet for /landowner/* pages
        │   ├── TraderLayout.jsx        # Sidebar + Outlet for /trader/* pages
        │   ├── AdminLayout.jsx         # Sidebar + Outlet for /admin/* pages
        │   ├── AccountSettings.jsx     # Shared settings panel (profile, password, notifications)
        │   ├── Navbar.jsx              # Top nav, language switcher, theme toggle, auth state
        │   ├── Footer.jsx
        │   ├── Toast.jsx               # Toast notification component
        │   ├── CustomSelect.jsx        # Theme-aware dropdown replacing native <select>
        │   ├── CropPicker.jsx          # Shared crop selector
        │   ├── FeatureCard.jsx         # Feature card used on the landing page
        │   ├── SuitBar.jsx             # Parameter suitability bar (N/P/K/pH etc. vs ideal range)
        │   ├── CalendarCard.jsx        # Planting/harvest calendar card
        │   ├── CompareCard.jsx         # Top-3 crops comparison table
        │   ├── HistoryPanel.jsx        # Prediction history (localStorage)
        │   ├── WeatherLocationPicker.jsx  # District picker + live weather banner
        │   ├── WeatherLocationPicker.css
        │   ├── CultivationTracker.jsx  # Cultivation task tracking UI component
        │   └── PayDialog.jsx           # Shared simulated-checkout modal (Marketplace + Trader Orders)
        │
        ├── pages/
        │   ├── HomePage.jsx            # Landing page (public)
        │   ├── LoginPage.jsx           # Login form (standalone, no Navbar)
        │   ├── RegisterPage.jsx        # Register form — Land Owner, Trader, or both
        │   ├── RoleSelectPage.jsx      # Role picker shown after login for dual-role users
        │   ├── MarketplacePage.jsx     # Shared marketplace — view switches by active role
        │   ├── About.jsx
        │   ├── ContactPage.jsx
        │   ├── CropRecommendation.jsx  # ML: full-analysis predict form + results
        │   ├── CropGuidance.jsx        # ML: crop lifecycle guide
        │   ├── YieldPrice.jsx          # ML: yield & revenue calculator (frontend-only)
        │   ├── Weather.jsx             # ML: weather & farm advisory
        │   ├── farms/
        │   │   ├── MyFarms.jsx
        │   │   ├── AddFarm.jsx
        │   │   ├── EditFarm.jsx
        │   │   └── FarmDetails.jsx
        │   ├── crops/
        │   │   ├── MyCrops.jsx
        │   │   ├── AddCrop.jsx
        │   │   └── CropDetails.jsx
        │   ├── cultivations/
        │   │   └── MyCultivations.jsx  # Uses CultivationTracker component
        │   ├── landowner/
        │   │   ├── LandOwnerDashboard.jsx
        │   │   ├── Settings.jsx
        │   │   └── HelpSupport.jsx
        │   ├── trader/
        │   │   ├── TraderDashboard.jsx
        │   │   ├── TraderRequests.jsx  # Pending purchase requests
        │   │   ├── TraderOrders.jsx    # Active orders (Confirmed/Delivered)
        │   │   ├── TraderHistory.jsx   # Completed/cancelled/rejected orders
        │   │   ├── TraderSettings.jsx  # Wraps AccountSettings
        │   │   └── TraderHelp.jsx      # FAQ accordion + Trader-specific help
        │   ├── ChangePasswordPage.jsx, PrivacyPage.jsx, PublicHelpPage.jsx
        │   └── admin/
        │       ├── AdminDashboard.jsx
        │       ├── AdminUsers.jsx      # User list, suspend/unsuspend/delete
        │       ├── AdminUserCreate.jsx
        │       ├── AdminUserImport.jsx # Bulk-create users from CSV
        │       ├── AdminFarms.jsx
        │       ├── AdminFarmImport.jsx # Bulk-create farms from CSV
        │       ├── AdminMarketplace.jsx
        │       ├── AdminActivity.jsx
        │       ├── AdminFeedback.jsx   # View, reply, resolve feedback tickets
        │       ├── AdminReports.jsx    # Stats charts + Export CSV
        │       ├── AdminJobs.jsx       # Last run of each scheduled job
        │       ├── AdminSecurity.jsx   # Authenticator app for admins
        │       └── AdminHarvestForecast.jsx  # Upcoming harvests across all farms, by district
        │
        ├── services/
        │   └── api.ts, live.ts         # fetch wrapper and session helpers; the live-updates socket
        │
        ├── utils/
        │   ├── cultivationApi.ts       # /cultivation/* calls (ML service, port 8001)
        │   └── labels.ts, ...          # Date, label and report helpers
        │
        ├── types/                      # API types generated by `npm run gen:api`
        │
        ├── data/
        │   ├── translations.js         # All UI strings in EN / SI / TA (all pages + admin)
        │   ├── cropData.js             # Crop labels, emoji, yield data, soil guide helpers
        │   ├── districtZones.js        # District → agro zone mapping (25 districts)
        │   └── farmOptions.js          # Static option lists for farm form dropdowns
        │
        └── styles/
            ├── globals.css             # CSS variables, dark/light theme tokens
            ├── Navbar.css
            ├── Footer.css
            ├── About.css
            ├── Contact.css
            ├── CropRecommendation.css
            ├── CropGuidance.css
            ├── YieldPrice.css
            └── Weather.css
```

---

## 4. How to Run

### Prerequisites

- Python 3.10+
- Node.js 22+
- PostgreSQL — database `smartagri` must exist

### Environment variables

Copy `backend/.env.example` to `backend/.env`:

```
PROJECT_NAME=Smart Agribusiness Decision Support System
DATABASE_URL=postgresql://user:password@localhost:5432/smartagri
SECRET_KEY=your-secret-key-here
ALGORITHM=HS256
ACCESS_TOKEN_EXPIRE_MINUTES=15
SMARTAGRI_CORS_ORIGINS=http://localhost:5173

# Admin account, created on first startup (both are required; there is no default)
ADMIN_EMAIL=admin@example.com
ADMIN_PASSWORD=choose-a-strong-password
ADMIN_FULL_NAME=System Administrator
```

Copy `frontend/.env.example` to `frontend/.env.local`:

```
# Leave empty for Vite dev proxy (recommended for local dev)
VITE_API_URL=

# Set only for production deployments
# VITE_API_URL=https://api.yourdomain.com
```

### Redis: job queue, caches and rate limits (optional)

Without `REDIS_URL` the backend sends e-mail itself, after the response, keeps its caches and rate-limit counts in
memory, and cancels week-old Pending orders when someone lists their orders. With it:

- mail goes through Redis to a Celery worker that retries failures;
- the same worker runs the scheduled jobs (`-B`): `orders.expire_stale` every hour and `accounts.cleanup` every night
  at 02:30 Sri Lanka time, and the alert jobs below. Run only one worker with `-B`;
- predictions (24 hours) and weather (10 minutes) are cached in Redis, and rate limits survive a restart.

If Redis is down the backend sends mail directly and both services fall back to memory. Celery does not run on
Windows, so locally add `REDIS_URL=redis://127.0.0.1:6381/0` to `backend/.env`, run `setup.bat` once (it builds the
worker image) and start as usual. The worker's output: `docker compose -f docker-compose.dev-db.yml logs worker`.

The alert jobs (`backend/app/services/alerts.py`, times in Sri Lanka). Each message is recorded in `alert_log`, so a
job that runs twice sends nothing twice. Weather comes from Open-Meteo, one request per district that has farms.

| Job | When | Tells |
|---|---|---|
| `alerts.weather` | 05:30 | farm owners: heavy rain tomorrow (bell and e-mail), heat, dry spell, blight risk (bell) |
| `alerts.storm` | hourly | farm owners: 20 mm of rain within 3 hours, looking 6 hours ahead (bell) |
| `alerts.expiring_orders` | every 15 minutes | whoever must answer a Pending order in its last day (bell and e-mail) |
| `alerts.task_reminders` | 18:00 | land owners with tasks tomorrow (e-mail) |
| `alerts.trader_digest` | Monday 07:00 | traders: new listings in categories they have ordered from (bell and e-mail) |

`users.email_alerts` (the Settings switch) stops the e-mails in this table only.

Admin > Scheduled jobs shows the last run of every job on the timetable (`job_runs`, one row per job, written by
`app/tasks/job_log.py`) and the next time it is due. It keeps counts and an error's class name, not messages; the
worker's log has the details. Without a worker every job shows "Not run yet".

On a server the `worker` service always runs, so the hourly expiry starts with the first deploy of this code. If a
server's `docker-compose.override.yml` passes settings to `backend`, give `worker` the same ones (database, SMTP,
`FRONTEND_URL`). It also needs the `uploads` volume (in the Compose file) to remove deleted accounts' photos; it
does not need `SECRET_KEY`. Mail, caches and rate limits stay off Redis by default: after the worker has those settings, set
`SMARTAGRI_REDIS_URL=redis://redis:6379/0` in the root `.env`. In the other order, mail is only printed to the
worker's log.

### Live updates

`POST /api/ws-ticket` (signed in) returns a ticket that works once, within a minute. The browser opens `/ws`, sends
`{"ticket": ...}` as its first message and then only listens. Messages are `{"type": ...}`: `notification.created`,
`order.created`, `order.status_changed`, `negotiation.message`, `listing.updated` (the owner and people with an open
order on it), `job.finished` (admins), `resync` after a lost connection, and `ping` every 30 seconds.

- **Nothing to call:** session hooks (`app/services/live_events.py`) signal whatever the ORM saves, after the commit.
  A bulk `update()` or `delete()` statement is not seen.
- **Redis:** with `REDIS_URL` signals go through pub/sub, so the worker's reach the browser. Without it they stay in
  the backend process, and what the worker changes shows at the next poll (once a minute while connected). On the
  live server this needs `SMARTAGRI_REDIS_URL`.
- **Access:** the socket closes (code 4401) when the account is suspended, deleted or has its password changed, and is
  checked again every 30 seconds. Signing out closes it from the browser. Another site's page is refused by `Origin`.

### Health, error tracking, logs and metrics

None of this needs an account to run the app. What is switched on, and where:

| Part | How it is switched on | What it does |
|---|---|---|
| `/health` | always | `200` only when the database answers, otherwise `503`. Redis is not checked |
| JSON logs | on in Docker (`SMARTAGRI_LOG_FORMAT=json`) | one line per request; nginx, backend and ML share a `request_id`, also returned as `X-Request-ID` |
| Error tracking | `SENTRY_DSN`, `SENTRY_BROWSER_DSN` | errors from the backend, ML service, worker and browser go to Sentry |
| Metrics | `SMARTAGRI_METRICS=true`, `COMPOSE_PROFILES=metrics` | request counts and times, predictions, job runs and queue length go to Grafana Cloud |

No codes, tokens, e-mail addresses, phone numbers, form contents or query strings are logged or reported. The one
exception is development: with `EMAIL_ENABLED=false` the app prints the e-mail it would have sent.

**Turning it on, on the server** (root `.env`, then `sudo docker compose up -d --build`):

```bash
SMARTAGRI_RELEASE=abc1234          # git rev-parse --short HEAD, at each deploy
SENTRY_DSN=...                     # Sentry project for Python
SENTRY_BROWSER_DSN=...             # Sentry project for React
SMARTAGRI_METRICS=true
COMPOSE_PROFILES=metrics           # starts the small Grafana Alloy sender
GRAFANA_PROM_URL=...               # the three values on Grafana Cloud's Prometheus "send metrics" page
GRAFANA_PROM_USER=...
GRAFANA_API_KEY=...
```

- **Sentry:** create the two projects, switch on "Prevent storing of IP addresses" in each, and keep e-mail alerts for
  new issues. The browser posts its reports to `/api/error-report` on this site, which passes them on.
- **Grafana:** import `monitoring/grafana-dashboard.json` and pick the Prometheus data source. Add an e-mail alert for
  `smartagri_job_succeeded == 0` and for `up{job="smartagri"} == 0`.
- **Outside uptime check:** with any uptime service, check `/health` and `/meta` every few minutes, one uploaded image
  URL, and the certificate's expiry date, with e-mail alerts. Pause it when the VM is stopped on purpose.
- **Azure credit:** in Cost Management, add a budget with an e-mail alert.

Metrics are never public: nginx has no route to `/metrics`.

### First run: database migration

```bash
cd backend
python -m alembic upgrade head
```

Migrations run automatically on startup via `_run_migrations()` in `main.py`. Running them manually on first setup ensures the database is ready before the ML service tries to access it. All tables are created: `users`, `farms`, `crops`, `cultivation_sessions`, `cultivation_tasks`, `marketplace_listings`, `marketplace_orders`, `marketplace_negotiation_messages`, `notifications`, `ratings`, `payments`, `user_activity`, `feedback`.

### Start all services

**Option A — One command:**
```
start-services.bat
```
Opens three terminal windows (kills old processes on 8000/8001/5173 first).

**Option B — Three terminals:**

```bash
# Terminal 1 — Main API (auth, farms, crops, marketplace, admin) — port 8000
cd backend
uvicorn app.main:app --reload --port 8000

# Terminal 2 — ML Service (predict, guidance, weather, cultivation) — port 8001
cd backend
uvicorn ml_service.app:app --reload --port 8001

# Terminal 3 — Frontend — port 5173
cd frontend
npm install     # first run only
npm run dev
```

### Train ML models (first run or after dataset changes)

```bash
cd backend
uv sync --locked
uv run python ai_models/training/train_full_model.py
uv run python ai_models/training/generate_guidance.py   # optional — regenerates crop_guidance.json
```

Training takes 3–5 minutes and writes `.pkl` files to `backend/ai_models/training/models/`.
(`train_simplified_model.py` no longer exists — the "Quick Predict" mode it trained was removed 2026-07-14; see §5a.)

### Run tests

```bash
python -m pytest backend/tests/ -v
```

CI holds coverage at 89% or more for `app` and 84% or more for `ml_service`. Browser tests and the Lighthouse check
are described in `frontend/e2e/README.md`; the load test and its targets are in the README.

### Security scan

With the Docker stack running, `bash .github/scripts/zap.sh` scans what a visitor gets from nginx with OWASP ZAP (about
1.2 GB to download the first time, about 2 GB of memory to run). It writes `zap-report/`; verdicts on rules are in
`.github/zap-rules.conf` and their reasons in `docs/audit.md`. Run it against a throwaway stack: the crawler clicks things.

### Admin account

The admin user is created when the main API starts, from `ADMIN_EMAIL` and `ADMIN_PASSWORD` in `.env`. Neither value is stored in the code: if either is not set, no admin account is created and a warning is logged at startup. `ADMIN_FULL_NAME` is optional (default `System Administrator`). The account gets the Admin role, and it is created only if no user with that e-mail exists yet.

---

## 5. Machine Learning Pipeline

### Prediction Mode

Crop Recommendation runs on a single mode — **Full Analysis**: 7 numeric + 4 categorical = 11 input params, scored by an RF + XGBoost ensemble at ~90% Top-1 / ~99% Top-3 accuracy.

A second, lighter "Quick Predict" mode existed from 2026-06 through 2026-07-14 and was removed after it proved too inaccurate to keep in production. See **§5a** below for what it was and why it was retired.

### Full Mode — Feature Engineering

Seven raw numeric inputs are expanded to 13 by adding derived features:

| Derived Feature | Formula | Why |
|---|---|---|
| `N_P_Ratio` | N / (P + 1) | Nutrient balance matters more than absolute amounts |
| `N_K_Ratio` | N / (K + 1) | Same rationale |
| `P_K_Ratio` | P / (K + 1) | Same rationale |
| `NPK_Sum` | N + P + K | Total nutrient load |
| `Rainfall_Temp_Ratio` | Rainfall / (Temperature + 1) | Climate stress index |
| `pH_Squared` | pH² | pH has a non-linear effect; squaring amplifies deviations from neutral |

Four categorical features (Soil_Type, Agro_Zone, Irrigation, Season) are one-hot encoded, giving a final feature vector of ~50+ columns.

### The Ensemble

```
Input vector (50+ features)
         │
    ┌────┴────┐
    RF        XGBoost
    │         │
    proba     proba
    └────┬────┘
    Average (soft voting)
         │
    Calibrate (temperature scaling)
         │
    Final confidence scores
```

**Random Forest:** 300 trees trained independently (bagging). Good at low-variance predictions, handles diverse feature types well.

**XGBoost:** Trees trained sequentially — each corrects the previous one (boosting). Captures complex feature interactions RF misses.

**Soft Voting:** Both models output a probability distribution over 34 crops. The distributions are averaged — this almost always beats either model alone.

### Calibration (Temperature Scaling)

```
p_calibrated = softmax(log(p_raw) / T)
```

`T` is found by minimising Negative Log-Likelihood on a held-out calibration set (15% of data). For this model T ≈ 0.60 — the ensemble was underconfident; calibration sharpens predictions.

### Train / Cal / Test Split

```
17,768 rows
│
├── 70% Training    (12,436 rows) → fits RF and XGBoost
├── 15% Calibration  (2,666 rows) → finds optimal temperature T
└── 15% Test         (2,666 rows) → measures final accuracy
```

All splits use stratified sampling to ensure every crop is proportionally represented.

### Explainable AI (XAI)

For every Full Analysis prediction, the system computes per-prediction feature contributions:

1. Find all RF trees that voted for the predicted crop (up to 50 trees).
2. Walk each tree's decision path for this specific input.
3. At each split node, compute the impurity reduction.
4. Accumulate impurity reduction per feature across all trees.
5. Normalise to sum to 1.

**Direction** (`positive` / `negative` / `neutral`) is computed by comparing the user's value against the crop's ideal range in `crop_info.json`. No SHAP library required; runs in ~10ms per prediction.

### 5a. Retired: Simplified Model ("Quick Predict")

**Status:** removed 2026-07-14. `train_simplified_model.py` and its generated artifacts (`crop_model_simple.pkl`, `label_encoder_simple.pkl`, `model_info_simple.pkl`) were deleted; the `/predict/simple` endpoint, `SimplifiedModeRequest` schema, and the frontend mode toggle were removed from the codebase. This section is kept as a record of what existed and why it was cut.

**Why it was created**

Most smallholder farmers don't have a soil-test kit and can't supply N, P, K, or pH values on the spot — those four fields in Full Analysis require either a lab test or an extension officer visit. Quick Predict was built as a low-friction alternative: give it just the four categorical fields the farmer already knows off the top of their head — `Soil_Type`, `Agro_Zone`, `Irrigation`, `Season` (plus an optional `District`) — and get an instant recommendation with no soil test needed.

It went through two iterations:
- **v1 — categorical-only:** one-hot-encoded `Soil_Type` / `Agro_Zone` / `Irrigation` / `Season` (optionally `District`), Random Forest with `GridSearchCV`.
- **v2 — weather-enhanced:** added three numeric features (`Temperature`, `Rainfall`, `Humidity`) auto-filled from the live Open-Meteo weather API the moment the farmer picked a district, plus one engineered ratio (`Rainfall_Temp_Ratio`), on the theory that free, auto-fetched climate data would recover some of the accuracy lost by dropping soil chemistry.

**Why it failed**

| Model | Input | Accuracy (Top-1) |
|---|---|---|
| Full Analysis | 7 numeric + 4 categorical (11 params) | **90.7%** |
| Quick Predict v2 (weather-enhanced) | 4 categorical + 3 weather numerics | **65.3%** |

A ~25-point accuracy gap persisted no matter how the categorical/weather model was tuned (`GridSearchCV` swept `n_estimators`, `max_depth`, `min_samples_split/leaf`, `max_features` — see the deleted training script for the full grid). The root cause wasn't hyperparameters, it was feature signal: soil nutrient levels (N/P/K) and pH are the dominant predictors of what a crop needs to thrive, and no combination of soil-*type*, zone, irrigation method, season, or ambient weather fully substitutes for actually measuring them. Categorical features tell you what *kind* of place a field is; N/P/K and pH tell you what condition that specific field is actually in right now — and that distinction is what crop suitability hinges on.

A 65% top-1 model means roughly one in three farmers would have been steered toward a suboptimal or wrong crop for their season — an unacceptable failure rate for a recommendation with real planting-season consequences. Presenting that alongside a 90.7%-accurate mode as an equally valid "quick" choice risked farmers defaulting to the faster, less accurate option without understanding the trade-off. The team decided one trustworthy mode beats two modes where one quietly underperforms, and retired Quick Predict rather than keep shipping it.

**Where this leaves the product:** Full Analysis remains the only prediction path. To lower the friction that motivated Quick Predict in the first place, the weather auto-fill (`Temperature`, `Rainfall`, `Humidity` populated from `/weather` once a district is selected) was kept in Full Analysis — farmers only need to manually supply N, P, K, and pH, ideally from a soil test or extension-officer visit.

---

## 6. Backend Architecture

The backend is **two independent FastAPI applications**, both started from the `backend/` directory.

### ML Service — `ml_service/app.py` (port 8001)

One FastAPI app, split by feature into packages. At startup it:
1. Loads 3 pickle files from `models/` (full model + label encoder + model info)
2. Loads `crop_info.json` (ideal ranges for 34 crops) and `crop_guidance.json` (lifecycle data for 41 crops)
3. Pre-computes `feature_columns` as a set for O(1) lookup during inference
4. Extracts the RF sub-model from the ensemble via `named_estimators_["rf"]` for XAI
5. Loads training statistics (mean/std) from `model_info_full.pkl` for outlier detection
6. Reads calibration temperature T from `model_info_full.pkl`

**Inference path (no pandas):** Input dicts are converted directly to NumPy arrays via `_build_full_input()`. One-hot encoding is replicated by building a `{col_val: 1}` dict and reading columns in saved feature order.

**Prediction cache:** In Redis for 24 hours when `REDIS_URL` is set, otherwise a process-local LRU dict (max 500 entries). Identical inputs return immediately without running the model.

**Outlier detection:** Values more than ±3 standard deviations from training mean trigger a warning in the response.

**Cultivation tracker (ML service):** `POST /cultivation` reads `crop_guidance.json` and auto-generates a date-stamped task list persisted to PostgreSQL. All cultivation endpoints (`/cultivation/*`) are served by the ML service on port 8001 — the main API has no cultivation router.

**Weather module:** `/weather` calls Open-Meteo forecast and archive APIs in parallel via `httpx`. Derives the current Sri Lanka season (Maha/Yala/Year-round) from the calendar date and generates contextual farm advisory messages.

### Main API — `app/main.py` (port 8000)

Full-featured FastAPI app with PostgreSQL persistence. At startup it runs Alembic migrations automatically (`_run_migrations()`) then auto-creates the admin user if none exists (`ensure_admin_user`).

**Module layout:**

| Module | Responsibility |
|---|---|
| `api/auth.py` | `/auth/*` — register, login, admin MFA, refresh, logout, `/me` (read, update, password, export, delete) |
| `routers/farm.py` | `/api/farms/*` — CRUD, land-owner-only |
| `routers/crop.py` | `/api/*` crop endpoints — CRUD, land-owner-only |
| `routers/marketplace.py` | `/api/marketplace/*` — listings, orders, order lifecycle, negotiation |
| `routers/notifications.py` | `/api/notifications/*` — list, unread count, mark read |
| `routers/ratings.py` | `/api/ratings/*` — submit/read order ratings, seller aggregate |
| `routers/payments.py` | Simulated checkout — one endpoint, no real gateway |
| `routers/admin.py` | `/api/admin/*` — users, farms, activity, feedback, reports, marketplace, bulk import, harvest forecast, scheduled jobs, CSV exports |
| `models/` | SQLAlchemy ORM models: User, Farm, Crop, CultivationSession, CultivationTask, MarketplaceListing, MarketplaceOrder, MarketplaceNegotiationMessage, Notification, Rating, Payment, UserActivity, Feedback |
| `schemas/` | Pydantic request/response models |
| `routers/live.py` | `POST /api/ws-ticket` and the `/ws` socket |
| `services/`, `tasks/` | Business logic, and the Celery tasks that run it on a timetable |
| `core/security.py` | JWT creation/verification, password hashing (Argon2; older PBKDF2 hashes are upgraded at login) |
| `core/deps.py` | FastAPI dependencies: `get_db`, `get_current_user`, `get_current_land_owner`, `get_current_trader` |
| `core/limiter.py` | slowapi rate limiter, applied per-route via `@limiter.limit(...)` |
| `db/database.py` | SQLAlchemy engine, `SessionLocal`, declarative `Base` |

**Database schema:**

| Table | Primary Key | Notes |
|---|---|---|
| `users` | `id` (int) | `email` unique; `roles` JSON array; `is_suspended` bool; `is_verified` bool (default false for new accounts); `email_verification_token` varchar(255); `reset_token` varchar(255); `reset_token_expires` timestamptz; `email_alerts` bool (default true) |
| `farms` | `id` (UUID) | `owner_id` → users.id |
| `crops` | `id` (UUID) | `farm_id` → farms.id (CASCADE), `owner_id` → users.id |
| `cultivation_sessions` | `id` (UUID) | `crop_id` → crops.id (SET NULL), `farm_id` → farms.id (SET NULL) |
| `cultivation_tasks` | `id` (varchar) | `session_id` → cultivation_sessions.id (CASCADE) |
| `marketplace_listings` | `id` (int) | `seller_id` → users.id; `listing_type`, `location`, `image` columns |
| `marketplace_orders` | `id` (UUID) | `listing_id` → listings.id, `buyer_id` / `seller_id` → users.id; status: Pending/Confirmed/Delivered/Completed/Rejected/Cancelled; `proposed_price`, `agreed_price`, `counter_offer_price`, `buyer_note`, `seller_note`, `accepted_at`, `delivered_at`, `completed_at`; `payment_status`: Unpaid/Paid, `paid_at` |
| `marketplace_negotiation_messages` | `id` (int) | `order_id` → orders.id (CASCADE); `sender_id` → users.id; `message`, `proposed_price`, `created_at` — append-only thread; the "current offer" is snapshotted onto the order's own `buyer_note`/`seller_note`/`counter_offer_price` |
| `notifications` | `id` (int) | `user_id` → users.id; `type`, `title`, `message`, `is_read` (bool), `created_at` |
| `alert_log` | `id` (int) | `user_id` → users.id; `key` (unique per user), `day`, `created_at`: marks what the alert jobs already sent |
| `job_runs` | `job` (varchar) | task name; `started_at`, `finished_at`, `ok`, `counts`, `error`: the last run of each scheduled job |
| `ratings` | `id` (int) | `order_id` → orders.id (unique); `reviewer_id` / `seller_id` → users.id; `score` (1–5), `comment`, `created_at` |
| `payments` | `id` (UUID) | `order_id` → orders.id (CASCADE); `amount` (Numeric), `currency` (default `LKR`); `status`: Initiated/Paid/Failed/Cancelled/Chargedback (only `Paid` is actually used — the enum was sized for a real gateway's states); `payhere_payment_id`, `raw_notify_payload` (both unused, vestigial from the removed PayHere integration, left nullable rather than migrating them away); `created_at`, `updated_at`. One row per simulated payment |
| `user_activity` | `id` (int) | `actor_id` (int, not name), `action`, `target`, `timestamp` |
| `refresh_tokens` | `id` | one row per issued refresh token, so a reused one can be detected |
| `admin_mfa`, `admin_recovery_codes` | | an admin's encrypted authenticator secret and single-use recovery codes |
| `feedback` | `id` (int) | `user_id` → users.id; `type`, `subject`, `message`; `status`: open/resolved; `reply` text |

**Authentication flow:**
1. Client `POST /auth/register` with `roles: [...]` (array — a user can register as Land Owner, Trader, or both at once) → server creates account (`is_verified=false`), emails a 6-digit verification code
2. User enters the code → `POST /auth/verify-email {email, code}` → account activated (code expires; `resend-verification` can issue a new one)
3. Client `POST /auth/login` → server checks `is_verified` and `is_suspended`, then returns `{access_token, redirect_to, user}` and sets the refresh token in an httpOnly cookie (`smartagri_rt`, `Path=/auth`, Secure, SameSite=Lax)
4. Client keeps the access token (15 minutes) in memory only and the user object in localStorage; it attaches the access token as `Authorization: Bearer <token>` on subsequent requests. `POST /auth/refresh` (cookie plus the `X-Requested-With: smartagri` header) returns a new access token and rotates the cookie when the access token expires or the page is reloaded (the frontend's `request()` wrapper does this automatically on a 401, then retries once; `restoreSession()` does it before the first render). A refresh token used a second time after a 10-second overlap ends every session of that user. `POST /auth/logout` ends this sign-in. See `docs/adr/0003`
5. `get_current_user` dependency decodes the token on every protected route
6. An account created by a CSV import has `must_change_password` set: login redirects it to `/change-password`, and every protected route answers `403 PASSWORD_CHANGE_REQUIRED` except `GET /auth/me` and `PUT /auth/me/password`. Changing or resetting the password clears it

**Forgot password flow:**
1. Client `POST /auth/forgot-password` → server emails a reset link (token valid 1 hour)
2. User clicks link → `POST /auth/reset-password` with new password
3. Server validates token expiry, updates password, clears reset fields

**Roles and sessions:**
5. `get_current_land_owner` / `get_current_trader` additionally check the `roles` array
6. Multi-role users choose their active role on `/role-select`; active role stored in `localStorage('sa-active-role')`
7. 401 responses cause the frontend to clear the session and redirect to `/login`

---

## 7. Frontend Architecture

### Routing

All routes are defined in `App.jsx` using React Router v7:

| Path | Component | Auth required |
|---|---|---|
| `/login` | `LoginPage` | No (standalone, no Navbar) |
| `/register` | `RegisterPage` | No (standalone, no Navbar) |
| `/verify-email-sent` | `VerifyEmailSentPage` | No — shown after registration |
| `/verify-email?token=` | `VerifyEmailPage` | No — activates account via token |
| `/forgot-password` | `ForgotPasswordPage` | No — linked from login page |
| `/reset-password?token=` | `ResetPasswordPage` | No — linked from reset email |
| `/role-select` | `RoleSelectPage` | JWT (shown after login for dual-role users) |
| `/change-password` | `ChangePasswordPage` | JWT — first login of an imported account |
| `/` | `HomePage` | No |
| `/marketplace` | `MarketplacePage` | No (view switches by active role) |
| `/crop-recommendation` | `CropRecommendation` | No |
| `/crop-guidance` | `CropGuidance` | No |
| `/wx` | `Weather` | No |
| `/yield-price` | `YieldPrice` | No |
| `/about` | `About` | No |
| `/contact` | `ContactPage` | No |
| `/privacy` | `PrivacyPage` | No |
| `/help` | `PublicHelpPage` | No |
| `/dashboard/admin` | → redirect to `/admin/dashboard` | — |
| `/dashboard/trader` | → redirect to `/trader/dashboard` | — |
| `/landowner/dashboard` | `LandOwnerDashboard` | Land Owner JWT |
| `/landowner/farms` | `MyFarms` | Land Owner JWT |
| `/landowner/farms/add` | `AddFarm` | Land Owner JWT |
| `/landowner/farms/edit/:id` | `EditFarm` | Land Owner JWT |
| `/landowner/farms/:id` | `FarmDetails` | Land Owner JWT |
| `/landowner/crops` | `MyCrops` | Land Owner JWT |
| `/landowner/crops/add` | `AddCrop` | Land Owner JWT |
| `/landowner/crops/:id` | `CropDetails` | Land Owner JWT |
| `/landowner/cultivations` | `MyCultivations` | Land Owner JWT |
| `/landowner/settings` | `Settings` | Land Owner JWT |
| `/landowner/help` | `HelpSupport` | Land Owner JWT |
| `/trader/dashboard` | `TraderDashboard` | Trader JWT |
| `/trader/requests` | `TraderRequests` | Trader JWT |
| `/trader/orders` | `TraderOrders` | Trader JWT |
| `/trader/history` | `TraderHistory` | Trader JWT |
| `/trader/settings` | `TraderSettings` | Trader JWT |
| `/trader/help` | `TraderHelp` | Trader JWT |
| `/admin/dashboard` | `AdminDashboard` | Admin JWT |
| `/admin/users` | `AdminUsers` | Admin JWT |
| `/admin/users/create` | `AdminUserCreate` | Admin JWT |
| `/admin/users/import` | `AdminUserImport` | Admin JWT — bulk-create users from CSV |
| `/admin/marketplace` | `AdminMarketplace` | Admin JWT |
| `/admin/farms` | `AdminFarms` | Admin JWT |
| `/admin/farms/import` | `AdminFarmImport` | Admin JWT — bulk-create farms from CSV |
| `/admin/activity` | `AdminActivity` | Admin JWT |
| `/admin/feedback` | `AdminFeedback` | Admin JWT |
| `/admin/reports` | `AdminReports` | Admin JWT |
| `/admin/jobs` | `AdminJobs` | Admin JWT |
| `/admin/security` | `AdminSecurity` | Admin JWT — authenticator app |
| `/admin/harvest-forecast` | `AdminHarvestForecast` | Admin JWT — upcoming harvests across all farms |

### Layouts

**`AppLayout`** wraps all public and ML-tool pages. It renders the shared `Navbar` and passes shared state (`lang`, `setLang`, `weather`, `setWeather`, `setPage`) via React Router's `useOutletContext`. Wrapper components in `App.jsx` (e.g. `CropRecommendationPage`) bridge the outlet context to the props the original ML pages expect.

**`LandOwnerLayout`** wraps all `/landowner/*` routes. Renders a sidebar navigation, checks JWT state, and redirects unauthenticated users to `/login`.

**`TraderLayout`** wraps all `/trader/*` routes. 7-item sidebar (Dashboard, Marketplace, My Requests, My Orders, Transaction History, Settings, Help). Includes notification bell, profile dropdown, feedback modal, and Switch Role button for dual-role users. Redirects non-Trader active roles to `/login`.

**`AdminLayout`** wraps all `/admin/*` routes. Renders an admin-specific sidebar. Redirects non-Admin users to `/login`.

### Global State — `AppContext`

| State | Type | Purpose |
|---|---|---|
| `lang` | `"en" \| "si" \| "ta"` | Active language — persisted to `localStorage('smartagri_lang')` |
| `weather` | object or null | Latest fetched weather — shared across pages |
| `theme` | `"dark" \| "light"` | UI theme — persisted to localStorage as `sa-theme` |
| `toggleTheme` | function | Flips between dark and light mode |

### Auth Session & Multi-Role — `services/api.ts`

The access token is kept in a variable inside `services/api.ts` (never in storage); the user object is in localStorage (`smartagri_user`); the refresh token is an httpOnly cookie that scripts cannot read. `restoreSession()` runs in `main.jsx` before the app renders and gets a new access token with the cookie. The `request()` wrapper attaches the token as a Bearer header on every call, refreshes once on a 401, and if that fails clears the session and redirects to `/login`. `logout()` clears the session and calls `POST /auth/logout`.

Multi-role helpers also live in `services/api.ts`:
- `getActiveRole()` — reads `localStorage('sa-active-role')`; falls back to the first role in `user.roles`
- `setActiveRole(role)` — writes to localStorage
- `isDualRole()` — true if user holds both Land Owner and Trader roles
- **Rule:** always use `getActiveRole()` for role-conditional UI, never `user.role` directly

### Vite Proxy

In development, all API traffic is proxied by Vite — no CORS configuration needed:

| Path prefix | Target |
|---|---|
| `/auth`, `/api` | `http://localhost:8000` (Main API) |
| `/predict`, `/weather`, `/cultivation`, `/guidance`, `/meta`, `/health` | `http://localhost:8001` (ML Service) |

Note: `/weather` has an HTML bypass so browser navigation to `/weather` serves the React SPA instead of proxying to the ML service.

### Persistence

| Store | Key | Contents |
|---|---|---|
| localStorage | `smartagri_user` | Serialised user object |
| localStorage | `smartagri_lang` | Active language: `"en"`, `"si"`, or `"ta"` |
| localStorage | `sa-active-role` | Active role for multi-role users: `"Land Owner"` or `"Trader"` |
| localStorage | `smartagri_history` | Last 10 ML predictions |
| localStorage | `sa-theme` | `"dark"` or `"light"` |
| sessionStorage | form fields | Crop recommendation form inputs (survives page refresh) |

### Translations

All UI text lives in `src/data/translations.js` keyed by language code. Components receive a `t` prop (the current language's string map). No i18n library — deliberately simple.

### Mock Fallback

If the `/health` check on startup fails (backend not running), `isMock` is set to `true` in `CropRecommendation`. The app shows an orange warning banner and generates a random mock result so the ML UI is always navigable without a running backend.

---

## 8. API Reference

### ML Service (port 8001)

#### `GET /health`

```json
{
  "status": "ok",
  "version": "5.3.0",
  "full_model": { "loaded": true, "accuracy": 0.9070, "type": "VotingClassifier(RF+XGBoost)", "calibration_T": 0.5997 },
  "crop_info_crops": 41,
  "cache_entries": 0
}
```

#### `GET /meta`

Returns all valid input values (soil types, zones, districts, seasons, irrigation types). The frontend uses this to build dropdowns.

#### `POST /predict/full`

**Request:**
```json
{
  "N": 100, "P": 60, "K": 91,
  "Temperature": 27.0, "Rainfall": 1050.0, "pH": 6.3, "Humidity": 72.0,
  "Soil_Type": "Sandy Loam", "Agro_Zone": "Dry Zone",
  "Irrigation": "Rainfed", "Season": "Yala"
}
```

**Validation:** N 0–300, P 0–200, K 0–300, Temperature 5–45°C, Rainfall 0–5000 mm, pH 3.0–10.0, Humidity 0–100%.

**Response:**
```json
{
  "success": true,
  "data": {
    "mode": "full",
    "recommended_crop": "Tomato",
    "confidence": 0.87,
    "low_confidence": false,
    "top_3": [{ "crop": "Tomato", "confidence": 0.87, "crop_info": {} }],
    "xai_features": [{ "feature": "Rainfall", "score": 0.22, "direction": "positive", "value": 1050, "ideal_min": 600, "ideal_max": 1200 }],
    "xai_is_global": false,
    "xai_summary": { "en": "...", "si": "...", "ta": "..." },
    "warnings": [],
    "planting_calendar": { "plant_start": 4, "plant_end": 5, "harvest_start": 7, "harvest_end": 9 },
    "crop_info": {}
  }
}
```

#### `GET /guidance`

Returns sorted list of all 41 crops that have lifecycle guidance. `{ "crops": [...], "total": 41 }`

#### `GET /guidance/{crop_name}`

Full lifecycle data for one crop: growth stages, fertilisation schedule, irrigation, diseases, pests, risks, harvest guide. Returns `404` if no guidance exists.

#### `POST /cultivation`

Starts a cultivation session. Auto-generates a task list from `crop_guidance.json` dated from `planting_date`.

```json
{ "user_id": "user-abc", "crop": "Tomato", "planting_date": "2026-06-01", "district": "Kandy" }
```

Returns `201` with the full session including all generated tasks.

#### `GET /cultivation/{user_id}`

Returns all cultivation sessions (with tasks) for a user.

#### `PUT /cultivation/{user_id}/{id}/task/{task_id}`

Updates task status: `done` | `skipped` | `pending` | `overdue`. Note: the session ID field in the response is `id` (not `session_id`).

#### `DELETE /cultivation/{user_id}/{session_id}`

Marks session as `"abandoned"`. Returns `204`.

#### `GET /weather?district={district}`

Live conditions + 7-day forecast (Open-Meteo) + season-to-date rainfall + farm advisory messages for one of the 25 Sri Lankan districts. Returns `400` for unknown district, `502`/`503` if upstream API is unreachable.

---

### Main API (port 8000)

#### Auth — `POST /auth/register`

Registers a new account as **Land Owner**, **Trader**, or both at once (Admin cannot self-register). Rate-limited to 5/minute.

```json
{ "full_name": "Sunil Perera", "email": "sunil@example.com", "password": "<password>", "roles": ["Land Owner"] }
```

Returns `201` with `{ message, email }`. The account is created but **not yet active** — the user must enter the 6-digit code emailed to them (`POST /auth/verify-email`) before logging in. If `EMAIL_ENABLED=false`, the account is auto-verified so local dev doesn't need a real mailbox.

If the email already exists and verified with a *different* role than requested, this call adds the new role to the existing account instead of erroring, returning `200` with `{ message: "Role added successfully...", email }`.

#### Auth — `POST /auth/resend-verification?email=<email>`

Issues a new verification code. Always returns `200 { message }` regardless of whether the email exists or is already verified (prevents enumeration). Rate-limited to 5/minute.

#### Auth — `POST /auth/verify-email`

```json
{ "email": "sunil@example.com", "code": "482913" }
```

Marks the account `is_verified=true` and clears the code. Returns `200 { message }` on success, `400` if the code is wrong, expired, or the account is already verified.

#### Auth — `POST /auth/login`

```json
{ "email": "sunil@example.com", "password": "<password>" }
```

Returns `AuthResponse { access_token, token_type, redirect_to, user }` and sets the `smartagri_rt` refresh cookie (httpOnly, Secure, SameSite=Lax, `Path=/auth`).
- `403 { detail: "EMAIL_NOT_VERIFIED" }` — account not yet verified
- `403 { detail: "ACCOUNT_SUSPENDED" }` — account suspended by admin
- `401` — wrong credentials
- Rate-limited; repeated failed attempts from the same client eventually get `429`

#### Auth — admin authenticator app

`POST /auth/login` for an admin who has turned the authenticator app on returns `{ mfa_required: true, mfa_token }` with no access token and no cookie. `POST /auth/login/mfa` with `{ mfa_token, code }` (a 6-digit code or a recovery code) then returns the normal `AuthResponse` and sets the cookie; `401` for a wrong code or an expired token, and five wrong codes lock the step for five minutes. Admin only, signed in: `GET /auth/mfa` (`{ enabled, recovery_codes_left }`), `POST /auth/mfa/setup` (`{ secret, otpauth_uri }`, not yet on), `POST /auth/mfa/enable` with `{ code }` (returns `{ recovery_codes }`, shown once), `POST /auth/mfa/disable` with `{ password, code }` (`204`). See `docs/adr/0004`. A lost phone: `python scripts/reset_admin_mfa.py <email>` from `backend`.

#### Auth — `GET /auth/me/export` (download my data)

Signed in, any role; 5 requests a minute. Returns `200` with a JSON attachment (`smartagri-my-data.json`, `Cache-Control: no-store`) holding `profile`, `farms`, `crops`, `cultivations` (with tasks), `listings`, `orders` (each with `messages`, `payments` and the other party's name), `ratings`, `notifications`, `activity` and `feedback`. Photos are listed as `/uploads/...` paths only. Never included: password hash, tokens, verification or reset codes, the authenticator secret and recovery codes, the raw payment payload, and other people's email, phone or account id. `401` when not signed in.

#### Auth — `POST /auth/refresh`

No body. Reads the `smartagri_rt` cookie and needs the header `X-Requested-With: smartagri` (`403` without it, or when `Origin` is neither in `SMARTAGRI_CORS_ORIGINS` nor the request's own address). Returns `{ access_token, token_type }` and sets the next cookie in the family. `401` (and the cookie is cleared) when the cookie is missing, expired, from a signed-out or suspended user, or a token that was already used more than 10 seconds ago, which also signs out every device of that user. The frontend's `request()` wrapper calls this automatically on a `401` and retries the original request once.

#### Auth — `POST /auth/logout`

No body; same cookie and header as refresh. Ends this sign-in's token family and clears the cookie. `204`, also when there is no cookie.

#### Auth — `POST /auth/forgot-password`

```json
{ "email": "sunil@example.com" }
```

Sends a reset link valid for 1 hour. Always returns `200 { message }` (prevents enumeration). Only sends if the account exists and is verified.

#### Auth — `POST /auth/reset-password`

```json
{ "token": "<reset_token>", "new_password": "<new-password>" }
```

Validates token is not expired, updates password, clears reset fields. Returns `400` for invalid/expired token.

#### Auth — `GET /auth/me`

Returns the current user. Requires Bearer token.

#### Auth — `PUT /auth/me`

Updates `full_name`, `email`, or `profile_image` (base64 string). Requires Bearer token.

#### Auth — `PUT /auth/me/password`

```json
{ "current_password": "...", "new_password": "..." }
```

Returns `400` if `current_password` is wrong or the new password is the same. Returns the user with a new token pair.

#### Auth — `DELETE /auth/me`

Asks for the authenticated user's account to be deleted 7 days later. Returns the user with
`deletion_scheduled_for` set; asking again does not move the date. `409 OPEN_ORDERS` while any of their orders is
Pending, Confirmed or Delivered; `400` for an admin.

#### Auth — `PUT /auth/me/language`

`{ "language": "en" | "si" | "ta" }`. Saved with the account so e-mails go out in the same language as the screens.

#### Auth — `PUT /auth/me/email-alerts`
`{ "email_alerts": false }` stops the weather, reminder, expiry-warning and weekly-summary e-mails; codes, password
resets and order updates are always sent. Returns the user, whose `email_alerts` is `true` by default.

#### Auth — `POST /auth/me/keep`

Cancels a deletion during the 7 days. Returns the user.

---

#### Farms — all require Land Owner JWT

| Method | Path | Description |
|---|---|---|
| `POST` | `/api/farms` | Create a farm |
| `GET` | `/api/farms` | List the user's farms |
| `GET` | `/api/farms/{id}` | Get one farm |
| `PUT` | `/api/farms/{id}` | Update a farm |
| `DELETE` | `/api/farms/{id}` | Delete a farm |

**Farm fields:** `farm_name`, `location`, `district`, `farm_size`, `size_unit` (default `"acres"`), `soil_type`, `irrigation_type`, `cultivated_crops`, `season`, `image_data` (base64, optional).

---

#### Crops — all require Land Owner JWT

| Method | Path | Description |
|---|---|---|
| `POST` | `/api/crops` | Create a crop record |
| `GET` | `/api/crops` | List all crops for the user |
| `GET` | `/api/crops/{id}` | Get one crop |
| `PUT` | `/api/crops/{id}` | Update a crop |
| `DELETE` | `/api/crops/{id}` | Delete a crop |
| `GET` | `/api/farms/{farm_id}/crops` | List all crops for a specific farm |

**Crop fields:** `farm_id`, `crop_name`, `crop_type`, `category`, `growth_stage`, `planting_date`, `expected_harvest_date`, `status`, `season` (optional). Crops are cascade-deleted when their farm is deleted.

---

#### Marketplace — JWT required for write operations

| Method | Path | Who | Description |
|---|---|---|---|
| `GET` | `/api/marketplace/listings` | Anyone | Browse all active listings |
| `POST` | `/api/marketplace/listings` | Land Owner / Trader | Create a listing |
| `PUT` | `/api/marketplace/listings/{id}` | Seller | Update listing |
| `DELETE` | `/api/marketplace/listings/{id}` | Seller | Remove listing |
| `GET` | `/api/marketplace/orders` | JWT | All orders where user is buyer or seller |
| `POST` | `/api/marketplace/orders` | Trader / Land Owner | Place a purchase request |
| `PUT` | `/api/marketplace/orders/{id}/status` | Seller / Buyer | Update order status |

Order status lifecycle: `Pending → Confirmed` (seller) `→ Delivered` (seller) `→ Completed` (buyer), or `Rejected` / `Cancelled`. The `Confirmed → Delivered` transition is blocked server-side until the buyer pays (see Payments below, currently a simulated checkout) — `payment_status` must be `Paid`.
Seller phone number is included in the order response (`seller_phone`).

---

#### Marketplace — supplementary endpoints

| Method | Path | Who | Description |
|---|---|---|---|
| `GET` | `/api/marketplace/listings/me` | JWT | List the current user's own listings |
| `GET` | `/api/marketplace/listings/{id}` | Anyone | Get one listing |
| `PUT` | `/api/marketplace/orders/{id}/status` | Seller / Buyer | Update order status (`Confirmed`, `Delivered`, `Completed`, `Rejected`, `Cancelled`) |
| `POST` | `/api/marketplace/orders/{id}/negotiation` | Buyer or Seller | Post a negotiation message with optional `proposed_price` |
| `GET` | `/api/marketplace/history` | JWT | Completed/rejected/cancelled orders |

---

#### Notifications — JWT required

| Method | Path | Description |
|---|---|---|
| `GET` | `/api/notifications` | List all notifications for the current user |
| `GET` | `/api/notifications/unread-count` | Returns `{"count": N}` — used for the bell badge |
| `POST` | `/api/notifications/{id}/read` | Mark one notification as read |
| `POST` | `/api/notifications/read-all` | Mark all notifications as read |

Notifications are auto-created by the backend when: a purchase request is placed (seller notified), an order is confirmed/delivered/completed (buyer notified), a negotiation message is sent.

---

#### Ratings — JWT required

| Method | Path | Description |
|---|---|---|
| `POST` | `/api/ratings/orders/{order_id}` | Submit a rating `{score: 1–5, comment: "…"}` for a completed order |
| `GET` | `/api/ratings/orders/{order_id}` | Get the rating for a specific order |
| `GET` | `/api/ratings/users/{user_id}` | Get aggregate rating for a user `{average_score, total_ratings}` |

Ratings can only be submitted once per order, and only after the order reaches `Completed` status.

---

#### Payments — simulated checkout

No real payment gateway is integrated. PayHere was the original plan, but its sandbox signup requires business/ownership verification a student project can't provide, so checkout is a self-contained simulator instead — a fake card-entry form (`PayDialog.jsx`) that, after a short delay, calls this endpoint to mark the order paid directly.

| Method | Path | Who | Description |
|---|---|---|---|
| `POST` | `/api/marketplace/orders/{order_id}/payment/simulate` | Buyer | Order must be `Confirmed` and not already paid. Computes the total server-side from `agreed_price × requested_quantity` (never trusts a client amount), creates a `Payment` row already in `Paid` status, and sets the order's `payment_status=Paid` + `paid_at` — synchronously, in the same request. Notifies the seller in-app and by email. Returns `400` if the order isn't `Confirmed` or is already paid. |

Once `payment_status=Paid`, the order's `Confirmed → Delivered` transition (blocked otherwise — see `update_order_status` in `marketplace_service.py`) becomes available to the seller.

---

#### Admin — Admin JWT required for all endpoints (`/api/admin/*`)

| Method | Path | Description |
|---|---|---|
| `GET` | `/api/admin/users` | List all users with `is_verified`, role badges, status |
| `POST` | `/api/admin/users` | Create a user account |
| `PATCH` | `/api/admin/users/{id}` | Suspend or unsuspend a user (`{"is_suspended": true/false}`) |
| `DELETE` | `/api/admin/users/{id}` | Delete a user |
| `POST` | `/api/admin/users/{id}/resend-verification` | Resend verification code for an unverified user |
| `POST` | `/api/admin/users/bulk` | Bulk-create users from an uploaded CSV; each must change the password at first login |
| `GET` | `/api/admin/farms` | List all farms across all users |
| `POST` | `/api/admin/farms/bulk` | Bulk-create farms from an uploaded CSV; new farmer accounts must change the password at first login |
| `GET` | `/api/admin/marketplace/listings` | All listings (any status) |
| `PATCH` | `/api/admin/marketplace/listings/{id}/archive` | Archive a listing |
| `GET` | `/api/admin/marketplace/orders` | All orders platform-wide |
| `GET` | `/api/admin/activity` | User activity log |
| `GET` | `/api/admin/feedback` | All feedback submissions |
| `DELETE` | `/api/admin/feedback/{id}` | Delete a feedback submission |
| `POST` | `/api/admin/feedback/{id}/reply` | Reply to and resolve a feedback ticket |
| `POST` | `/api/admin/submit-feedback` | Submit feedback (any authenticated user — this is what the "Send Feedback" sidebar button calls) |
| `GET` | `/api/admin/reports` | Platform stats: `{users:{total,land_owners,traders,suspended}, farms:{total}, marketplace:{total_listings,total_orders}, feedback:{open}}` |
| `GET` | `/api/admin/harvest-forecast?district=` | Upcoming harvest dates derived from active cultivation sessions, optionally filtered by district |
| `GET` | `/api/admin/jobs` | Scheduled jobs: last run, result, next run and whether the worker is running |
| `GET` | `/api/admin/export/users.csv` | Download all users as CSV |
| `GET` | `/api/admin/export/orders.csv` | Download all orders as CSV |
| `GET` | `/api/admin/export/activity.csv` | Download activity log as CSV |
| `GET` | `/api/admin/export/farms.csv` | Download all farms as CSV |
| `GET` | `/api/admin/export/harvest.csv` | Download the harvest forecast as CSV |

---

## 9. Project Evolution

### v1.0 — Original baseline

- Single FastAPI ML backend with `/predict/full` only
- Plain `RandomForestClassifier` with `GridSearchCV`
- Basic JSON response — crop name and confidence score only
- No explanations, no language support, no frontend

### v2.0 — Bug fixes and dataset standardisation

- **Critical bug fixed:** Confidence score used the class label integer as an array index instead of the predicted class index — completely wrong probabilities.
- Dataset cleaned: crop names normalised; irrigation collapsed to 3 canonical values; seasons to 3.
- `standardize_dataset.py` added for reproducible cleaning.

### v3.0 — React frontend and full crop coverage

- React + Vite frontend built from scratch.
- Trilingual UI: English, සිංහල, தமிழ்.
- District picker with automatic agro-zone resolution.
- Two-mode form: Quick Predict + Full Analysis. (Quick Predict later removed in v9.0 — see §5a.)
- `crop_info.json` expanded to cover all 34 crops.

### v4.0 — Explainable AI and UX improvements

- Per-prediction XAI via RF decision path traversal.
- Natural-language XAI summary in all 3 languages.
- Out-of-distribution detection (±3σ warnings).
- `low_confidence` flag (< 60%).
- Planting calendar and crop comparison table (top-3).

### v5.0 — Ensemble model

- Full mode switched from single RF to soft-voting ensemble: RF + ExtraTrees + HGB×2.
- Top-1 accuracy: 87% → 90%. Top-3: 98% → 99%.
- Temperature scaling (calibration) added.

### v5.1 — Bug fixes and code organisation

- `TRAIN_STATS` now loaded from `model_info_full.pkl` — stays in sync after retraining.
- 3-way 70/15/15 split for calibration (previous version had data leakage).
- 882-line monolith split into 9 focused files; CSS and translations extracted.
- Prediction history panel, soil identification guide modal added.

### v5.2 — Technology reduction and model improvement

- Ensemble simplified: ExtraTrees + HGB×2 replaced by **XGBoost**. Two models instead of four. Accuracy maintained at ~90%.
- **pandas removed from inference:** input arrays now built directly as NumPy arrays.
- **scipy removed entirely:** `minimize_scalar` replaced with a 15-line golden-section search (scipy was a 50MB dependency used for one function call).
- XAI extraction bug fixed: RF sub-model extracted from ensemble via `named_estimators_["rf"]`.
- All 14 tests pass.

### v5.3 — New feature modules

- **Crop Guidance:** `GET /guidance` and `GET /guidance/{crop_name}` added; `CropGuidance.jsx` page.
- **Cultivation Tracker:** cultivation endpoints added; `CultivationTracker.jsx` component.
- **Weather & Farm Advisory:** `GET /weather` endpoint; `Weather.jsx` page; `WeatherLocationPicker.jsx` shared component.
- **Yield & Price Calculator:** `YieldPrice.jsx` page added.

### v6.0 — Multi-role platform

- **Second backend service added (port 8000):** FastAPI + SQLAlchemy + PostgreSQL. Handles auth, farms, crops, marketplace, and admin.
- **JWT authentication:** register/login for Land Owner and Trader roles; Admin auto-created on startup.
- **Land Owner portal:** full CRUD for farms, crops, and cultivation sessions with DB persistence.
- **Role-based dashboards:** Admin and Trader dashboards.
- **Marketplace page** added.
- **React Router v6** routing with `AppLayout` and `LandOwnerLayout` shell components.
- **Dark mode / light mode** with `data-theme` CSS variable, persisted to localStorage.
- `services/api.js` added — a `fetch()`-based `request()` wrapper (no axios or other HTTP library) for farm, crop, and platform API calls.
- Cultivation tracker sessions migrated from in-memory ML service storage to PostgreSQL (`cultivation_sessions` + `cultivation_tasks` tables, 2 Alembic migrations).
- Frontend i18n expanded; `AppContext` updated to include theme state.

### v7.0 — Platform features, notifications, and admin tools

- **Phone number field** added to user profiles; shown on marketplace listings and order detail cards.
- **In-app notification system:** `notifications` DB table; bell icon with unread badge (polled every 30 seconds at the time); mark-read and mark-all-read. Backend auto-creates notifications on purchase, confirmation, delivery, and completion events.
- **Email notifications via SMTP:** order lifecycle events trigger emails when `EMAIL_ENABLED=true`; falls back to console logging in dev.
- **Marketplace search & filters:** name search, min/max price, district filter — all applied server-side on the listings endpoint.
- **PDF export:** `exportSessionPDF()` in `MyCultivations.jsx` uses `jsPDF` to generate a cultivation report for any active session client-side.
- **5-star rating & review:** `ratings` DB table; `POST /api/ratings/orders/{id}` (once per order, Completed only); aggregate shown per seller.
- **Admin CSV exports:** `GET /api/admin/export/{users,orders,activity}.csv` — streamed as `StreamingResponse` with `text/csv` content type.
- **Admin resend verification:** `POST /api/admin/users/{id}/resend-verification`; `is_verified` field now force-included in `/api/admin/users` response (was being silently dropped by FastAPI's `response_model` filter).
- **Cultivation task status:** ML service task update uses `{"status": "done"|"skipped"|"pending"|"overdue"}` (not `{"completed": bool}`).
- **Multi-role accounts:** dual Land Owner + Trader users select active role at login; `Switch Role` button in sidebars for instant switching without re-login.
- **Email-based registration with a code, not a link:** `POST /auth/verify-email` takes `{email, code}` — a 6-digit code emailed on registration, entered on `VerifyCodePage` — replacing the earlier link/token design.
- **Marketplace negotiation:** buyers and sellers exchange counter-offers via `POST /api/marketplace/orders/{id}/negotiation`, persisted as an append-only `marketplace_negotiation_messages` thread (separate from the "current offer" snapshot on the order itself).
- **Admin bulk import:** `AdminUserImport.jsx` / `AdminFarmImport.jsx` + `POST /api/admin/users/bulk` / `/api/admin/farms/bulk` — create many users or farms from an uploaded CSV in one action.
- **Admin harvest forecast:** `AdminHarvestForecast.jsx` + `GET /api/admin/harvest-forecast` — upcoming harvest dates derived from active cultivation sessions across all farms, filterable by district, exportable as CSV.

### v8.0 — Payment step added to the order lifecycle (2026-07-13)

- **Payment step added to the order lifecycle:** after the seller confirms an order, the buyer must pay before the seller can mark it `Delivered` — enforced server-side in `update_order_status()`, not just in the UI.
- **New `payments` table and `Payment` model:** `marketplace_orders` gained `payment_status` (`Unpaid`/`Paid`) and `paid_at`.
- **New shared `PayDialog.jsx` component:** a checkout modal, used from both `MarketplacePage.jsx` and `TraderOrders.jsx`.
- **Receipt PDF:** `exportReceiptPDF()` in `MarketplacePage.jsx`, modeled on the existing `exportSessionPDF()` pattern — downloadable once an order is paid.
- **Initially built against PayHere** (Sri Lanka's local gateway) with a signature-verified webhook and hosted checkout redirect. **Replaced the same day** — PayHere's sandbox signup turned out to require business/ownership/integration details a student project can't provide. `routers/payments.py` and `services/payment_service.py` now implement a self-contained simulated checkout instead (`POST .../payment/simulate` — one endpoint, no external config, no webhook): `PayDialog.jsx` shows a clearly-labeled "Demo Mode" fake card form that, after a short delay, marks the order paid directly. Everything downstream (the `payment_status` gate, the `payments` table, the receipt PDF) is unaffected by which mechanism reaches `Paid`.

### v9.0 — Simplified model retired (2026-07-14)

- **"Quick Predict" mode removed:** `train_simplified_model.py`, its three generated artifacts, the `/predict/simple` endpoint, `SimplifiedModeRequest` schema, and the frontend mode toggle were all deleted. Full details and rationale in **§5a "Retired: Simplified Model"**.
- **Why:** at 65.3% Top-1 accuracy (vs. 90.7% for Full Analysis), the weather-enhanced categorical-only model produced a wrong-crop recommendation roughly 1 in 3 times — too unreliable to keep offering as a peer option to Full Analysis.
- `FullModeRequest` re-based to inherit directly from Pydantic's `BaseModel` instead of the now-deleted `SimplifiedModeRequest` (previously `FullModeRequest` inherited shared fields/validators from it).
- Weather auto-fill (`Temperature`, `Rainfall`, `Humidity` from `/weather`) was kept in Full Analysis — the friction Quick Predict was meant to reduce is still addressed there, without the accuracy trade-off.
- `/health` no longer reports a `simple_model` block. `/predict/simple` now returns 404.

### v10.0 — Production hardening, guided-tour rework, and UX polish (2026-07-14 → 2026-07-18)

**Deployment & infrastructure**
- **HTTPS via Let's Encrypt on a free DuckDNS domain** (`smartagri-demo.duckdns.org`) — replaces the bare-IP `http://` link, which read as untrustworthy without a domain name or padlock. Certbot's systemd timer handles renewal; `frontend/nginx.conf` redirects plain HTTP and the bare IP to the HTTPS domain.
- **Fixed uploaded images being wiped on every redeploy/restart:** `backend/uploads` had no persistent volume in production — unlike Postgres's data dir, it lived in the container's ephemeral writable layer, so profile photos, marketplace listing images, and cultivation task photos vanished on every container recreation while the DB kept referencing them. `backend` and `ml` now mount the same named `uploads` Docker volume (see `docker-compose.yml`). Also fixed cultivation task photos specifically — they upload through the `ml` service, which was writing to its own container's uploads dir that nothing served.
- **Fixed a marketplace migration bug that could wipe a fresh database:** the migration created its ENUM types both explicitly and via `op.create_table()`'s automatic type creation, causing a `DuplicateObject` error that rolled back the entire migration transaction — including the `users` table — on first run against an empty database. Only surfaced now because local dev never re-runs migrations from empty.
- Added `.dockerignore` to `backend/` and `frontend/` so `.env` secrets don't get baked into built images.
- Fixed three separate nginx trailing-slash infinite-redirect loops (`/guidance`, `/predict`, `/cultivation`) that silently broke the crop-guidance dropdown and the "Start Growing" cultivation tracker; proxied `/health` through nginx so the homepage's "Platform Ready" connectivity check works.

**Guided tours**
- Removed auto-open-on-first-visit everywhere; the "Need Help" pill button (replacing the old bare "?" icon) is now the sole way to open a tour. Deleted the now-unused `useAutoOpenOnce` hook.
- `SpotlightTour` now filters its step list to only targets that currently exist and are visible on screen, computed fresh each time the tour opens — previously a step could point at content that didn't exist yet (e.g. an AI explanation card before a prediction had run).
- Fixed the tour briefly rendering in the wrong place on open: a page's `.page-transition` entrance animation makes it a `position: fixed` containing block for as long as the animation runs (same mechanism as `.navbar`'s `backdrop-filter`, documented in §7). The tour now portals straight to `document.body` so it's never nested inside an animating ancestor.
- Tours trimmed on simple pages (dashboards, My Farms/Crops) to non-obvious content only; expanded on the core AI tool pages, Marketplace, Cultivations, and Trader Orders/History to cover real parameters in depth. Fixed a dead tour target on the Land Owner Marketplace tour and a redundant Getting Started checklist item.

**Contact form & notifications**
- The Contact Us form now actually sends email via the existing SMTP pipeline (`POST /api/contact`) instead of just opening a `mailto:` link and unconditionally showing "Message Sent!".
- Admin replies to feedback/complaints now create an in-app notification and send a confirmation email to the user, reusing the marketplace order-update notification/email pattern.
- Contact/feedback email updated to the project's own address (Footer, Contact page, About page) instead of a placeholder.

**UI/UX polish**
- Lowered the navbar's hamburger-menu breakpoint from 1600px to 1500px. The navbar's own container-query system already handles narrowing down to ~1459px (measured worst case: Tamil labels, fully compressed); the old 1600px threshold meant desktop users at common scaled resolutions (e.g. a 1920×1080 laptop at Windows' default 125% scaling → 1536px effective viewport) only ever saw the mobile dropdown.
- Fixed remaining CSS Grid auto-fill gaps (`AdminReports`, `About`, `CropRecommendation`, `Weather`) — switched to auto-fit with a capped max column width so wide desktop screens don't show large empty gaps between cards, matching the fix already applied elsewhere (§7 responsive layout).
- Unified navbar's separate "My Farms" (Land Owner) / "My Orders" (Trader) links into a single "My Dashboard" link.
- Added upload size/type hints to every image picker (profile, farm, marketplace listing, cultivation task photo).
- Fixed a systemic `background` (shorthand) → `background-color` transition bug across 8 CSS files — the shorthand doesn't reliably re-trigger when only a referenced CSS custom property changes.
- Added `overflow-wrap: break-word` to every card/detail-row showing user-generated text, so long unbroken strings (farm/crop names, marketplace listings) can't overflow their container.
- Fixed inconsistent Weather stat cards on `/wx` (the "Wind Speed" label was the only one that wrapped to two lines) and a duplicate weather icon on the Condition card; fixed the same icon+label `StatCard` layout bug in `AdminDashboard` that was already fixed in Weather.

**Other**
- `backend/tests/test_api.py` now imports from `ml_service.app` directly instead of a `sys.path` hack.

**Final clean-up (Oct 2026)**
- Documentation clean-up: removed the default admin credentials and the list of dev account e-mails from the README, this file and `.env.example` (placeholder values only), and redacted e-mail addresses and phone numbers in the screenshots.
- Fixed a layout bug where the admin pages and the Land Owner / Trader Settings pages scrolled sideways on a phone: `.lo-main` is a flex item and needed `min-width: 0` so wide tables scroll inside their own wrapper; the All Farms and Marketplace admin tables now scroll horizontally instead of clipping.
- Removed two unused imports, stopped tracking the machine-specific `.claude/launch.json`, and corrected the Tailwind design note above.
- The hosted Azure demo was switched off to save credit; the README notes it is paused.

### v3.0.0 — Upgrade of the same app (2026-11 → 2026-12)

The version numbers above (up to v10.0) were informal. From the upgrade on, releases follow
[CHANGELOG.md](CHANGELOG.md), which calls the app as it stood before this work 2.0.0.

- **Foundations:** Python 3.13 with uv, lint and layer rules, a start on TypeScript with generated API types, database
  indexes and fewer queries.
- **Security and privacy:** refresh token in an httpOnly cookie, Argon2, optional authenticator app for admins,
  "download my data", account deletion with a 7-day wait, privacy page, report-only Content-Security-Policy.
- **Jobs and live updates:** Redis and Celery for e-mail and scheduled alerts; a WebSocket instead of waiting for polls.
- **Observability:** database health check, JSON logs, optional Sentry and Grafana Cloud.
- **Quality:** browser tests for every role and page, coverage floors, Lighthouse, ZAP and load tests.

Decisions are recorded in [docs/adr/](docs/adr/). The details are in the changelog.

---

## 10. Design Decisions

### Why two separate backend services?

The ML service (`ml_service/app.py`) is stateless — it only needs the trained model files and the `crop_guidance.json` at startup. Keeping it separate from the database-backed main API means: the ML service has no dependency on PostgreSQL and can be deployed or scaled independently; the main API has no ML dependency.

### Why PostgreSQL for the platform data?

Farms, crops, and cultivation sessions need proper relational integrity (a crop belongs to a farm; cultivation tasks cascade-delete with their session). PostgreSQL with SQLAlchemy and Alembic migrations is the standard choice for this shape of data.

### Why the refresh token is a cookie and the access token is in memory

A token in localStorage can be read by any script on the page. The long-lived refresh token is therefore an httpOnly cookie, rotated on every use so a copy is noticed, and the short-lived access token exists only in memory. See `docs/adr/0003`.

### Why no Redux or Zustand?

Global state is minimal: language, theme, and current weather. These fit comfortably in a single `AppContext`. A state library would add dependencies and indirection with no benefit.

### Why mostly plain CSS instead of Tailwind or a component library?

Almost every page is styled with hand-written CSS in `styles.css` and the per-feature files in `src/styles/`: it has no extra dependency, is easy to read, and the styles are simple enough that utility classes would not reduce complexity. The one exception is the Marketplace page, which uses Tailwind utilities (scoped to `MarketplacePage.jsx` in `tailwind.config.js`, with Tailwind's base reset turned off so it cannot restyle the rest of the app). Component libraries (MUI, Chakra) would significantly increase bundle size.

### Why keep Random Forest for XAI instead of XGBoost's built-in SHAP?

The RF path traversal code was already written, tested, and well-understood before XGBoost was added. Reusing it avoids adding complexity to the inference path. For a 2-model ensemble that already includes RF, it is the pragmatic choice.

### Why synthetic training data?

`merged_all_crops_clean.csv` is synthetic — generated to reflect agronomic relationships from published Sri Lankan DOA crop guides, not real field measurements. This is the primary weakness. Replacing it with real farmer data would be the highest-impact improvement possible. Until then, the model is a decision-support tool, not a replacement for agronomic expertise.

### Why temperature scaling for calibration?

Temperature scaling has one parameter (T) and cannot overfit. Platt scaling and isotonic regression have more parameters and can overfit a small calibration set. With 34 classes and ~2,600 calibration samples, the simpler method is correct.

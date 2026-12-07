# Baseline before the upgrade (phase 0)

Measured 2026-12-05 on `main` at `103b224`, before any upgrade work. Later phases compare against these numbers.

**Purpose of SmartAgri:** SmartAgri helps Sri Lankan land owners choose, grow and sell the right crop for their land,
and lets traders buy directly from them.

## How it was measured

- **Data:** a copy of the local database, restored into `smartagri_audit` on Docker PostgreSQL 16.15
  (`docker-compose.dev-db.yml`, port 5434). The copy matches the original: 14 tables, 546 rows, 36 indexes, the same
  sequences, NOT NULL columns and Alembic version (`p6q7r8s9t0u1`).
- **App:** a copy of `backend/` with its own `.env` (because `.env` is loaded with `override=True`), its own copy of the
  uploaded photos, and email switched off. Both services print the database they use at start-up.
- **Frontend:** the production build (`npm run build`, served by `vite preview`).
- **Machine:** a Windows laptop with Kaspersky, which injects about 850 KB of scripts into every page. Lighthouse
  numbers here are therefore worse than real; CI numbers (phase 8) will be the reliable ones.

## Tests

| Suite | Result |
|---|---|
| Backend pytest, SQLite (default) | 143 passed, 0 skipped |
| Backend pytest, PostgreSQL 16 (`smartagri_test`) | 143 passed, 0 skipped |
| Guard against non-test databases | Refused `smartagri`, `smartagri_audit` and a throwaway database; the throwaway table survived |

CI still runs only 4 of the 5 test files and uses Python 3.11 with `postgres:16` (Debian); fixed later in phase 0.

## API response times

30 requests each after 3 warm-up requests, one uvicorn worker, signed in as admin where needed.

| Endpoint | Median ms | p95 ms | Max ms |
|---|---|---|---|
| GET /api/marketplace/listings (guest) | 91 | 112 | 118 |
| GET /api/marketplace/listings/{id} | 13 | 17 | 18 |
| GET /api/admin/marketplace/listings | 39 | 53 | 56 |
| GET /api/admin/marketplace/orders | 76 | 93 | 96 |
| POST /predict/full (new input each time) | 180 | 202 | 207 |
| POST /predict/full (same input, cached) | 2 | 2 | 2 |

## Database

`pg_stat_statements` on the Docker database; queries counted per request for every GET endpoint without path parameters.

| Finding | Detail | Fix in |
|---|---|---|
| **Photos stored inside the database** | 4 listings keep their photo as base64 text (up to 234 KB each), and 2 users their profile photo (up to 146 KB). The guest marketplace response is **406 KB** and `/api/admin/users` **275 KB**; the admin orders query takes 47 ms for 21 rows because it reads those listing photos | 1 (move them into `uploads/`, on a copy first; live data only after asking) |
| **No compression** | API responses are sent without gzip | 1 |
| **N+1 query** | `/api/admin/harvest-forecast` runs one query per cultivation session (18 queries for 14 sessions) | 1 |
| Foreign keys without an index | `cultivation_sessions.farm_id`, `marketplace_negotiation_messages.sender_id`, `ratings.rater_id`, `user_activity.actor_id` | 1 |
| Everything else | 1 to 7 queries per request; no other N+1 pattern found | — |

The tables are still small (at most 232 rows), so sequential scans are expected and not a finding.

## Lighthouse and axe

Lighthouse 12.8 (phone and desktop presets) and axe-core 4.14, production build. A throwaway land-owner account in the
audit copy was used for its dashboard.

| Page | Phone perf | Desktop perf | Accessibility | Best practices | Phone LCP | Page weight |
|---|---|---|---|---|---|---|
| Home (guest) | 47 | 76 | 93 | 82 | 21.7 s | 3.8 MB |
| Marketplace (guest) | 31 | 76 | 96 | 82 | 22.6 s | 5.0 MB |
| Land-owner dashboard | 60 | 75 | 100 | 82 | 21.4 s | 3.7 MB |
| Admin dashboard | 62 | 74 | 96 | 82 | 20.6 s | 3.7 MB |

Best practices lose points only for "not HTTPS", which is expected on localhost.

| Finding | Detail | Fix in |
|---|---|---|
| **Two background images weigh 5.3 MB** | `hero-bg.jpeg` 2.7 MB (home) and `about-bg.png` 2.6 MB, which `globals.css` loads on every page, including the dashboards. This alone causes the 20-second phone LCP | 0b (look and feel) |
| Fonts from Google | Poppins and the Sinhala/Tamil fonts come from `fonts.gstatic.com` | 0b (self-hosted fonts) |
| Marketplace layout shift | CLS 0.19 on phones | 0b |
| axe: `label-content-name-mismatch` (serious) | On all four pages (2 to 4 elements): visible text and accessible name differ | 0b |
| axe: `color-contrast` (serious) | Home 2, marketplace 3, admin dashboard 5 elements | 0b |
| axe: landmarks (moderate) | Duplicate `main`/`banner` landmarks, `heading-order` on home | 0b |

# Changelog

All notable changes to SmartAgri. Versions follow [semantic versioning](https://semver.org/).

## [Unreleased]

### Added
- `docs/baseline.md`: tests, response times, database queries, Lighthouse and axe scores before the upgrade.
- `docs/adr/`: decision records, starting with 0001 (local database in Docker).
- `docker-compose.dev-db.yml`: optional local PostgreSQL 16 on port 5434, the server's version.
- Start-up line naming the database each service uses (never the password).
- Test guard: the backend tests refuse any database whose name does not end in `_test`.
- CI downloads the trained model and runs every backend test file; any skipped test fails the run.
- The Docker smoke test uploads a photo through each service and reads both back through nginx, before and after the
  containers are recreated.

### Changed
- `.gitignore` shares only `docs/baseline.md`, `docs/audit.md`, `docs/adr/` and `docs/model-card.md`; other files in
  `docs/` stay private.
- `start-services.bat` and `stop-services.bat`: plain ASCII with Windows line endings, wait for each service to answer
  instead of a fixed 8 seconds, and stop services by command line and port instead of window title.
- Container images pinned to exact versions in Compose, the Dockerfiles and CI.

## [2.0.0] - 2026-12-05

The app as it was before the upgrade plan: land owners, traders, dual-role accounts and admin; crop recommendation
(Random Forest + XGBoost) with explanations; crop guidance and cultivation tracking; marketplace with negotiation,
simulated payments and ratings; English, Sinhala and Tamil; light and dark themes.

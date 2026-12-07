# 0001 Local development database in Docker (PostgreSQL 16)

- **Status:** accepted
- **Date:** 2026-12-05
- **Phase:** 0

## Context

The server runs PostgreSQL 16 on Alpine (`postgres:16-alpine` in `docker-compose.yml`). Development machines used
whatever PostgreSQL was installed locally; on one of them that was PostgreSQL 18, shared with another project. Code could
work on the PC and fail on the server, and one project's database password could reach another project's data.

The backend tests also drop every table in the database they are given, so pointing them at the wrong database would
wipe it.

## Decision

- An optional `docker-compose.dev-db.yml` runs `postgres:16.15-alpine3.24`, the server's major version and the same
  Alpine base (text sorts the same way), on `127.0.0.1:5434`, with its own password in an ignored `.env.devdb`.
- It holds three databases: `smartagri` (everyday work), `smartagri_audit` (a copy for audits and destructive testing)
  and `smartagri_test` (automated tests).
- `backend/tests/db.py` refuses any `TEST_DATABASE_URL` whose database name does not end in `_test`.
- Both services print the host, port and name of the database they connect to at start-up (never the password).
- `pg_stat_statements` is loaded, for the query baseline.
- Each developer's `backend/.env` chooses the database, so nobody is forced to use Docker. The production Compose file
  does not change.

## Consequences

- PC, CI and server use the same PostgreSQL version; CI's service container now uses the same Alpine image.
- Moving data from PostgreSQL 18 to 16 is a downgrade, which PostgreSQL does not guarantee. It was tried with a
  plain-SQL dump and compared table by table (see `docs/baseline.md`); only a PostgreSQL 17+ setting
  (`transaction_timeout`) was rejected, which is harmless.
- `docker compose down -v` would delete the data: the volume is the data, so it is never removed without a dump.

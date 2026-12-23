# SmartAgri runbook

**No server exists now.** The Azure VM this was written for has been removed. Keep the steps for a future server; the
alerts and Azure resources named below are a record of how it was, not of anything running.

Backups, restore, deploy, rollback, the scheduler, and which alerts exist. For the person on call at the server (the
Azure VM `smartagri`, user `azureuser`, project in `~/SmartAgri`). Commands use `sudo docker compose`; on a PC without
sudo, drop `sudo`.

Every step marked **tested** was run for real on 2026-12-19 against the production `docker-compose.yml` on a PC (the VM
was stopped), with a copy of the real database. Steps marked **not run** need the Azure account and have never been
tried.

## 1. What runs, and where the data is

| Service | What it does | Data |
|---|---|---|
| `db` | PostgreSQL 16 | volume `pgdata` (**the only copy** of the data on the VM) |
| `backend`, `ml` | web API and model service | volume `uploads` (photos) |
| `redis` | job queue, caches, rate limits | volume `redisdata` |
| `worker` | sends the queued e-mails, runs the jobs, 2 slots | `uploads` |
| `beat` | the scheduler: puts each job on the queue at its time. **Exactly one.** | volume `beatdata` (schedule file) |
| `frontend` | nginx, the only public port (80/443) | |

## 2. Backups (H5)

`scripts/backup_db.py` (Python standard library, no install) does one nightly run:

1. `pg_dump -Fc` of the `db` service into `BACKUP_DIR`, named `smartagri_YYYY-MM-DD_HHMM.dump`.
2. Reads the dump back with `pg_restore --list` and demands the `users` table. A failed, empty or unreadable dump is
   deleted and **nothing else is touched**, so a bad night never costs an older good dump.
3. If `AZURE_STORAGE_ACCOUNT` and `AZURE_BACKUP_CONTAINER` are set, uploads it to Azure Blob Storage: the second place,
   because `BACKUP_DIR` is on the same disk as `pgdata`.
4. Deletes local `smartagri_*.dump` files older than 14 days.

It exits 0 only if every step worked. `--check` exits 1 unless a dump under 26 hours old exists.

### Switch it on (once, on the VM)

```bash
cd ~/SmartAgri && git pull --ff-only
python3 --version        # the script needs 3.10 or newer
mkdir -p ~/backups
sudo tee /etc/cron.d/smartagri-backup >/dev/null <<'EOF'
# 21:15 UTC = 02:45 in Sri Lanka, after the 02:30 clean-up job.
15 21 * * * azureuser cd /home/azureuser/SmartAgri && BACKUP_DIR=/home/azureuser/backups COMPOSE_CMD="sudo docker compose" python3 scripts/backup_db.py >> /home/azureuser/backups/backup.log 2>&1
EOF
```

Run it once by hand and look at the result: `BACKUP_DIR=~/backups COMPOSE_CMD="sudo docker compose" python3 scripts/backup_db.py`
then `python3 scripts/backup_db.py --check`. Add the two Azure variables to the cron line when the storage below exists.

**Limits to know**

- Cron runs only while the VM is on. The VM is stopped on purpose to save credit, so **take a dump by hand before every
  stop** if the data changed.
- Nothing mails a failed backup by itself. Look at `backups/backup.log`, or run `--check` after a deploy. An alert for
  "no dump for 26 hours" is not built.
- Local dumps hold real user data: keep the folder out of git (the repo ignores `backups/`) and out of screenshots.

### Second place: Azure Blob Storage (**not run**)

Needs a storage account in the same Azure account (cost: cents a month for a few MB). Choose a unique `<account>` name.

```bash
az storage account create -n <account> -g smartagri -l centralindia --sku Standard_LRS \
  --kind StorageV2 --access-tier Cool --allow-blob-public-access false
az storage container create --account-name <account> -n smartagri-dumps --auth-mode login
az vm identity assign -g smartagri -n smartagri            # prints a principalId
az role assignment create --assignee <principalId> --role "Storage Blob Data Contributor" \
  --scope $(az storage account show -n <account> -g smartagri --query id -o tsv)
```

Keep 14 days there too (a lifecycle rule, `policy.json`):

```json
{"rules": [{"enabled": true, "name": "dumps-14-days", "type": "Lifecycle",
  "definition": {"filters": {"blobTypes": ["blockBlob"], "prefixMatch": ["smartagri-dumps/smartagri_"]},
                 "actions": {"baseBlob": {"delete": {"daysAfterModificationGreaterThan": 14}}}}}]}
```

```bash
az storage account management-policy create --account-name <account> -g smartagri --policy @policy.json
```

On the VM: install the Azure CLI, run `az login --identity` **as `azureuser`** (the script calls `az` without `sudo`; only Docker uses `sudo`), then add `AZURE_STORAGE_ACCOUNT=<account> AZURE_BACKUP_CONTAINER=smartagri-dumps` to the cron line.
No key or password is stored anywhere. If the upload fails the run exits 1 and the local dump stays.

## 3. Restore from a dump (**tested**)

Use this when the database is damaged or gone (`pgdata` lost). It takes about a minute for the current data.

```bash
cd ~/SmartAgri
# 1. Pick the dump: the newest in ~/backups, or download one from Blob Storage.
ls -t ~/backups/smartagri_*.dump | head -3

# 2. Stop everything that writes. The db stays up.
sudo docker compose stop frontend backend ml worker beat

# 3. If the volume is gone or unusable, recreate it empty (this deletes what is in it):
#    sudo docker compose down && sudo docker volume rm smartagri_pgdata && sudo docker compose up -d db
#    Otherwise empty the database:
sudo docker compose exec -T db psql -U postgres -d postgres -c "drop database smartagri" -c "create database smartagri"

# 4. Restore.
sudo docker compose exec -T db pg_restore -U postgres -d smartagri --no-owner --exit-on-error < ~/backups/smartagri_2026-12-19_2115.dump

# 5. Start again. The backend applies any migration the dump is behind on.
sudo docker compose up -d

# 6. Check: row counts, migration head, the site.
sudo docker compose exec -T db psql -U postgres -d smartagri -c "select version_num from alembic_version" -c "select count(*) from users"
curl -s http://localhost/health
```

The volume name is `<project folder>_pgdata`; list it with `sudo docker volume ls`. Uploaded photos live in the `uploads`
volume and are **not** in the dump (see section 7).

**What was tested:** on 2026-12-19 a copy of the real database (5 users, 17 tables) was restored into the production
compose, the nightly script dumped it, the `pgdata` volume was deleted, and the dump was restored into the new empty
volume: every table's row count matched, `alembic_version` was `c9d0e1f2a3b5`, the site answered `/health` 200.

## 4. Deploy with a way back

```bash
cd ~/SmartAgri
# 1. Dump first, and keep the name: this is the rollback point.
BACKUP_DIR=~/backups COMPOSE_CMD="sudo docker compose" python3 scripts/backup_db.py
git rev-parse HEAD                                  # note the commit now running
# 2. Update.
git pull --ff-only && sudo docker compose up -d --build
# Once, only if the volumes were made while the containers ran as root (before this user
# was added): give them to the app, or uploads fail and the scheduler cannot start.
sudo docker compose run --rm --no-deps --user root backend chown -R app:app /app/uploads
sudo docker compose run --rm --no-deps --user root beat chown -R app:app /beat
sudo docker compose restart backend ml worker beat
# 3. Look at the new feature, then:  curl -s http://localhost/health/jobs   (503 is normal for the first hour)
```

## 5. Roll back a bad release (**tested**)

CD publishes images tagged `sha-<full 40-character commit>` to `ghcr.io/ravindu08/smartagri-backend` and
`smartagri-frontend`, **only for commits whose CI passed on `main`**. Check that one exists before you need it:

```bash
docker manifest inspect ghcr.io/ravindu08/smartagri-backend:sha-<commit>
```

(On 2026-12-19, `8bcad98` had none because CI failed on `main`; `2b01b27` and `cbfe8eb` had one.) If no image
exists, check out the old commit and rebuild instead: `git checkout <commit> && sudo docker compose up -d --build`
(then `git checkout main` before the next `git pull`).

**A. The release changed no database migration** (compare `ls backend/alembic/versions` between the commits): run the
old images.

```bash
sudo ROLLBACK_SHA=<full commit> docker compose -f docker-compose.yml -f docker-compose.rollback.yml up -d --no-build --pull always
```

Back to the new code later: `sudo docker compose up -d --build`.

**B. The release added a migration: restoring is required.** Old code does **not** refuse a newer schema. The tested
case: the `2b01b27` images against a database at `c9d0e1f2a3b5` start, log "Can't locate revision" as a warning, say
`/health` 200, and then `/api/marketplace/listings` returns **500**. So after the step above also do the restore of
section 3 with the dump from step 1 of the deploy (it holds the schema the old code expects), then start the old images.
Anything users saved between the deploy and the rollback is lost with it; say so to the owner first. Tested: with that
restore the old images served `/api/marketplace/listings` 200 and the table counts matched the dump.

## 6. The scheduler (H6)

`beat` is its own service so Docker restarts it when it dies (inside the worker it died unnoticed). Its schedule file is
on the `beatdata` volume, so a restart remembers what already ran. The worker runs 2 jobs at once, so one stuck e-mail
cannot hold up every job.

- **Is it alive?** `curl -s http://<site>/health/jobs`: `200 {"status":"ok"}` while the hourly job
  (`orders.expire_stale`, due at minute 5 of every hour, Sri Lanka time) has started within 2 hours; `503 {"status":"stale"}` otherwise, or
  `{"status":"unavailable"}` if the database cannot be read. It does not touch `/health`: a stopped scheduler does not
  take the site down. Point an uptime check at it (section 8).
- **Inside Docker:** `sudo docker compose ps` shows `beat` as `healthy` or `unhealthy` (same test, run every 5 minutes;
  the first 75 minutes after a start cannot fail). Docker does **not** restart an unhealthy container by itself, so
  the uptime check is the alert. The admin Jobs page shows each job's last run.
- **When it says stale:** `sudo docker compose logs --tail 50 beat worker redis`, then `sudo docker compose restart beat worker`.
  If `beat` will not start and the log mentions a database or "locking protocol", the schedule file is damaged
  (a Python 3.13 sqlite file with `-wal` and `-shm` companions): `sudo docker compose stop beat`, delete the three
  `celerybeat-schedule*` files in the `beatdata` volume (`sudo docker run --rm -v smartagri_beatdata:/b alpine sh -c 'rm -f /b/celerybeat-schedule*'`),
  `sudo docker compose up -d beat`.
- **Tested 2026-12-19:** beat (started 10:21 UTC) fired `orders.expire_stale` on its own at 10:35:00 UTC (16:05 in Sri Lanka); the worker ran it, wrote `job_runs`, `/health/jobs` answered 200 and `docker compose ps` showed `beat` as `healthy` A fresh database answered `/health/jobs` 503; after a run it answered 200 (also through nginx).
  `docker compose exec beat` with `SIGTERM` to PID 1 made Docker restart the container and the schedule files survived.
  The development stack (`docker-compose.dev-db.yml`, used by `start-services.bat`) still runs the scheduler inside its worker (`worker -B`): it was left as it was.
  `docker kill` does **not** restart it (Docker treats it as a manual stop).

## 7. Not covered

- **Uploaded photos** (`uploads` volume) are not in the database dump and have no backup routine. Lost photos cannot be
  recovered; the listings stay. Add a `tar` of the volume to the nightly run if that matters.
- **Redis** holds the queue and caches; losing it loses queued e-mails, nothing permanent.
- **Secrets** (server `.env`, override file) are not in git or the dump. Keep a copy in a password manager.

## 8. Alerts: which exist (M11)

State on **2026-12-19**, from the owner. Nothing in the repo can prove an alert exists, so only the owner's word counts.

| Alert | State | How to create or check it |
|---|---|---|
| Azure budget with e-mail alert | **Created** (owner, 2026-12-19) | Azure portal > Cost Management > Budgets |
| Sentry e-mail alert, Python project | **Not confirmed** | Sentry > the project > Alerts. The server also needs `SENTRY_DSN` in `.env` |
| Sentry e-mail alert, React project | **Not confirmed** | Same, with `SENTRY_BROWSER_DSN` |
| Grafana alerts (`smartagri_job_succeeded == 0`, `up{job="smartagri"} == 0`) | **Not confirmed** | Grafana Cloud > Alerting. Needs `COMPOSE_PROFILES=metrics` and the `GRAFANA_` values on the server |
| Outside uptime check on `/health`, `/meta`, one image URL, the certificate, and **`/health/jobs`** | **Not confirmed** | Any uptime service with e-mail alerts. Pause it when the VM is stopped on purpose |
| "No backup for 26 hours" | **Not built** | `scripts/backup_db.py --check` exists but nothing calls it yet |

"Not confirmed" means the owner did not know whether it exists. It is not the same as "missing": open each account and
change this table to *Created* or *Missing*.

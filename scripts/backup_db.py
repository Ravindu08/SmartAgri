#!/usr/bin/env python3
"""Nightly database dump for the production compose stack. Standard library only.

    python3 scripts/backup_db.py            # dump, check it, copy it, prune old ones
    python3 scripts/backup_db.py --check    # exit 1 unless a dump under 26 hours old exists

What it does, in this order:
  1. pg_dump (custom format) of the `db` service into BACKUP_DIR as
     smartagri_YYYY-MM-DD_HHMM.dump, written under a .partial name first.
  2. Proves the dump is readable (pg_restore --list shows the users table).
     A failed or unreadable dump is deleted and nothing else is touched, so a bad
     night never costs an older good dump.
  3. Copies it to Azure Blob Storage when AZURE_STORAGE_ACCOUNT and
     AZURE_BACKUP_CONTAINER are set (the "second place": BACKUP_DIR is on the same
     disk as the database).
  4. Deletes local smartagri_*.dump files older than 14 days. The same 14 days for
     the blobs is a lifecycle rule on the storage account (docs/runbook.md).

Settings (environment): BACKUP_DIR (default ~/backups), COMPOSE_CMD (default
"docker compose"; "sudo docker compose" if the user is not in the docker group),
POSTGRES_USER (default postgres), POSTGRES_DB (default smartagri).
Run it from the folder holding docker-compose.yml. The exit code is 0 only when
every step worked, so cron mails the failure.
"""

import argparse
import os
import shlex
import subprocess
import sys
from dataclasses import dataclass, field
from datetime import datetime, timedelta, timezone
from pathlib import Path

KEEP_DAYS = 14
MAX_AGE_HOURS = 26  # a nightly dump plus slack
PATTERN = "smartagri_*.dump"


@dataclass
class Result:
    ok: bool = True
    messages: list[str] = field(default_factory=list)

    def fail(self, message: str) -> "Result":
        self.ok = False
        self.messages.append(message)
        return self


def _compose() -> list[str]:
    return shlex.split(os.getenv("COMPOSE_CMD", "docker compose"))


def backup(
    folder: Path,
    now: datetime | None = None,
    runner=subprocess.run,
    azure_account: str = "",
    azure_container: str = "",
    keep_days: int = KEEP_DAYS,
) -> Result:
    now = now or datetime.now(timezone.utc)
    user = os.getenv("POSTGRES_USER", "postgres")
    database = os.getenv("POSTGRES_DB", "smartagri")
    compose = _compose()
    result = Result()
    folder.mkdir(parents=True, exist_ok=True)
    final = folder / f"smartagri_{now:%Y-%m-%d_%H%M}.dump"
    partial = final.with_name(final.name + ".partial")

    try:
        with partial.open("wb") as out:
            dump = runner(
                [*compose, "exec", "-T", "db", "pg_dump", "-U", user, "-d", database, "-Fc"],
                stdout=out,
                stderr=subprocess.PIPE,
            )
        if dump.returncode != 0:
            return result.fail(f"pg_dump failed ({dump.returncode}): {dump.stderr[-300:]!r}")
        if partial.stat().st_size == 0:
            return result.fail("pg_dump wrote an empty file")
        with partial.open("rb") as source:
            listing = runner(
                [*compose, "exec", "-T", "db", "pg_restore", "--list"],
                stdin=source,
                stdout=subprocess.PIPE,
                stderr=subprocess.PIPE,
            )
        if listing.returncode != 0 or b" users " not in listing.stdout:
            return result.fail("the dump cannot be read back (no users table in pg_restore --list)")
        partial.replace(final)
    finally:
        partial.unlink(missing_ok=True)
    result.messages.append(f"wrote {final.name} ({final.stat().st_size} bytes)")

    if azure_account and azure_container:
        upload = runner(
            [
                "az", "storage", "blob", "upload",
                "--account-name", azure_account,
                "--container-name", azure_container,
                "--name", final.name,
                "--file", str(final),
                "--auth-mode", "login",
                "--only-show-errors",
            ],
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
        )  # fmt: skip
        if upload.returncode != 0:
            result.fail(f"upload to Azure failed ({upload.returncode}): {upload.stderr[-300:]!r}")
        else:
            result.messages.append(f"uploaded to {azure_account}/{azure_container}")

    cutoff = (now - timedelta(days=keep_days)).timestamp()
    for old in folder.glob(PATTERN):
        if old != final and old.stat().st_mtime < cutoff:
            old.unlink()
            result.messages.append(f"pruned {old.name}")
    return result


def newest_age_ok(folder: Path, now: datetime | None = None, hours: int = MAX_AGE_HOURS) -> bool:
    now = now or datetime.now(timezone.utc)
    dumps = [p.stat().st_mtime for p in folder.glob(PATTERN)] if folder.is_dir() else []
    return bool(dumps) and now.timestamp() - max(dumps) <= hours * 3600


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    parser.add_argument("--check", action="store_true", help="only check the newest dump's age")
    args = parser.parse_args(argv)
    folder = Path(os.getenv("BACKUP_DIR") or Path.home() / "backups")
    if args.check:
        fresh = newest_age_ok(folder)
        print(
            "backups: ok"
            if fresh
            else f"backups: no dump under {MAX_AGE_HOURS} hours old in {folder}"
        )
        return 0 if fresh else 1
    result = backup(
        folder,
        azure_account=os.getenv("AZURE_STORAGE_ACCOUNT", ""),
        azure_container=os.getenv("AZURE_BACKUP_CONTAINER", ""),
    )
    for line in result.messages:
        print(line, file=sys.stdout if result.ok else sys.stderr)
    return 0 if result.ok else 1


if __name__ == "__main__":
    sys.exit(main())

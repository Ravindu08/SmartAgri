"""scripts/backup_db.py: a nightly dump that is proved readable, copied to a second
place, and pruned after 14 days. A failed dump must never cost an older good one."""

import importlib.util
import os
import subprocess
from datetime import datetime, timedelta, timezone
from pathlib import Path

import pytest

SCRIPT = Path(__file__).resolve().parents[2] / "scripts" / "backup_db.py"
spec = importlib.util.spec_from_file_location("backup_db", SCRIPT)
backup_db = importlib.util.module_from_spec(spec)
spec.loader.exec_module(backup_db)

NOW = datetime(2026, 12, 19, 21, 0, tzinfo=timezone.utc)
LISTING = "; Archive\n123; 1259 16394 TABLE public users postgres\n"


class FakeDocker:
    """Stands in for `docker compose exec` and `az`; records what was asked."""

    def __init__(self, dump=b"PGDMP-data", dump_rc=0, list_out=LISTING, az_rc=0):
        self.dump, self.dump_rc, self.list_out, self.az_rc = dump, dump_rc, list_out, az_rc
        self.calls = []

    def __call__(self, cmd, **kw):
        self.calls.append(cmd)
        if "pg_dump" in cmd:
            kw["stdout"].write(self.dump)
            return subprocess.CompletedProcess(cmd, self.dump_rc, b"", b"pg_dump: boom")
        if "pg_restore" in cmd:
            return subprocess.CompletedProcess(cmd, 0, self.list_out.encode(), b"")
        if cmd[0] == "az":
            return subprocess.CompletedProcess(cmd, self.az_rc, b"", b"az: failed")
        raise AssertionError(cmd)


@pytest.fixture
def folder(tmp_path):
    return tmp_path / "backups"


def _make(folder: Path, name: str, age_days: float) -> Path:
    folder.mkdir(exist_ok=True)
    path = folder / name
    path.write_bytes(b"old")
    stamp = (NOW - timedelta(days=age_days)).timestamp()
    os.utime(path, (stamp, stamp))
    return path


def _go(folder, fake, **kw):
    return backup_db.backup(folder, now=NOW, runner=fake, **kw)


def test_a_dump_is_written_under_a_dated_name_and_checked(folder):
    fake = FakeDocker()
    result = _go(folder, fake)
    assert result.ok
    assert [p.name for p in folder.iterdir()] == ["smartagri_2026-12-19_2100.dump"]
    assert (folder / "smartagri_2026-12-19_2100.dump").read_bytes() == b"PGDMP-data"
    assert any("pg_restore" in c for c in fake.calls)


def test_a_failed_dump_leaves_no_file_and_keeps_the_old_ones(folder):
    old = _make(folder, "smartagri_2026-11-01_0100.dump", age_days=48)
    result = _go(folder, FakeDocker(dump_rc=1))
    assert not result.ok
    assert sorted(p.name for p in folder.iterdir()) == [old.name]  # no partial, nothing pruned


def test_an_empty_dump_is_refused(folder):
    assert not _go(folder, FakeDocker(dump=b"")).ok
    assert list(folder.iterdir()) == []


def test_a_dump_pg_restore_cannot_read_is_refused_and_removed(folder):
    assert not _go(folder, FakeDocker(list_out="")).ok
    assert list(folder.iterdir()) == []


def test_a_dump_without_the_users_table_is_refused(folder):
    assert not _go(folder, FakeDocker(list_out="; Archive\n")).ok


def test_dumps_older_than_14_days_are_pruned_and_newer_ones_kept(folder):
    gone = _make(folder, "smartagri_2026-12-04_0100.dump", age_days=15)
    kept = _make(folder, "smartagri_2026-12-06_0100.dump", age_days=13)
    other = _make(folder, "notes.txt", age_days=90)  # not ours: never touched
    assert _go(folder, FakeDocker()).ok
    assert not gone.exists() and kept.exists() and other.exists()


def test_nothing_is_uploaded_unless_a_container_is_set(folder):
    fake = FakeDocker()
    _go(folder, fake)
    assert not any(c[0] == "az" for c in fake.calls)


def test_the_dump_is_uploaded_to_the_named_container(folder):
    fake = FakeDocker()
    result = _go(folder, fake, azure_account="acct", azure_container="dumps")
    assert result.ok
    (upload,) = [c for c in fake.calls if c[0] == "az"]
    assert upload[:4] == ["az", "storage", "blob", "upload"]
    assert upload[upload.index("--account-name") + 1] == "acct"
    assert upload[upload.index("--container-name") + 1] == "dumps"
    assert upload[upload.index("--name") + 1] == "smartagri_2026-12-19_2100.dump"


def test_a_failed_upload_fails_the_run_but_keeps_the_local_dump(folder):
    result = _go(folder, FakeDocker(az_rc=1), azure_account="a", azure_container="c")
    assert not result.ok
    assert (folder / "smartagri_2026-12-19_2100.dump").exists()


def test_check_passes_for_a_dump_under_26_hours_old(folder):
    _make(folder, "smartagri_2026-12-19_0100.dump", age_days=20 / 24)
    assert backup_db.newest_age_ok(folder, now=NOW)


def test_check_fails_for_an_old_dump_or_none(folder):
    assert not backup_db.newest_age_ok(folder, now=NOW)
    _make(folder, "smartagri_2026-12-17_0100.dump", age_days=2)
    assert not backup_db.newest_age_ok(folder, now=NOW)

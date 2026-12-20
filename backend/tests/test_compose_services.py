"""The production compose file keeps the scheduler apart from the worker.

With `worker -B` the scheduler lives inside the worker: when it dies the worker
keeps running, Docker never restarts it and the jobs stop without a sound.
"""

from pathlib import Path

import pytest
import yaml

COMPOSE = Path(__file__).resolve().parents[2] / "docker-compose.yml"
SERVICES = yaml.safe_load(COMPOSE.read_text(encoding="utf-8"))["services"]


def _command(name: str) -> str:
    command = SERVICES[name]["command"]
    return command if isinstance(command, str) else " ".join(command)


def test_only_one_service_runs_the_scheduler():
    runs_beat = [
        name for name in SERVICES if "command" in SERVICES[name] and " beat" in f" {_command(name)}"
    ]
    assert runs_beat == ["beat"]


def test_the_worker_has_no_embedded_scheduler_and_two_slots():
    command = _command("worker").split()
    assert "-B" not in command and "--beat" not in command
    assert command[command.index("--concurrency") + 1] == "2"


def test_the_schedule_file_is_on_a_named_volume():
    beat = SERVICES["beat"]
    command = _command("beat").split()
    path = Path(command[command.index("--schedule") + 1])
    mounts = [v.split(":") for v in beat["volumes"]]
    named = [m for m in mounts if m[0] in yaml.safe_load(COMPOSE.read_text())["volumes"]]
    assert any(path.parent.as_posix() == m[1] for m in named), (path, mounts)


def test_beat_is_restarted_and_checks_the_jobs():
    beat = SERVICES["beat"]
    assert beat["restart"] == "unless-stopped"
    assert "app.services.job_health" in " ".join(beat["healthcheck"]["test"])
    assert beat["healthcheck"].get("start_period")


@pytest.mark.parametrize("name", ["beat", "worker"])
def test_both_wait_for_redis(name):
    assert SERVICES[name]["depends_on"]["redis"]["condition"] == "service_healthy"


# --- The tracked environment file is a template, not something named like a secrets file -----------

ROOT = COMPOSE.parent


def _env_files(name: str) -> list[dict]:
    entries = SERVICES[name].get("env_file", [])
    if isinstance(entries, str):
        entries = [entries]
    return [e if isinstance(e, dict) else {"path": e} for e in entries]


@pytest.mark.parametrize("name", ["backend", "ml", "worker", "beat"])
def test_services_read_the_tracked_defaults_then_an_optional_local_file(name):
    files = _env_files(name)
    assert [Path(f["path"]).name for f in files] == [".env.docker.example", ".env.docker"]
    assert files[0].get("required", True) is True
    assert files[1].get("required") is False  # a server may add its own; nothing breaks without it


def test_the_defaults_file_exists_and_holds_no_real_secret():
    defaults = ROOT / "backend" / ".env.docker.example"
    values = dict(
        line.split("=", 1)
        for line in defaults.read_text(encoding="utf-8").splitlines()
        if "=" in line and not line.lstrip().startswith("#")
    )
    # The app refuses a SECRET_KEY that starts with CHANGE, so a copy that forgot to set one cannot start.
    assert values["SECRET_KEY"].startswith("CHANGE")


def test_no_file_named_like_a_secrets_file_is_tracked():
    import subprocess

    tracked = subprocess.run(
        ["git", "ls-files", "backend/.env.docker", "backend/.env"],
        cwd=ROOT,
        capture_output=True,
        text=True,
    )
    if tracked.returncode != 0:
        pytest.skip("not a git checkout")
    assert tracked.stdout.split() == []

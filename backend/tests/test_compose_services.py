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

"""
The worker is given the database and Redis settings but not SECRET_KEY, in
Docker and on the live server. None of its task modules may need it.
"""

import os
import subprocess
import sys
from pathlib import Path

from app.core.celery_app import celery_app


def test_every_worker_task_module_loads_without_secret_key():
    env = {k: v for k, v in os.environ.items() if k not in ("SECRET_KEY", "REDIS_URL")}
    env["DATABASE_URL"] = "sqlite:///:memory:"
    # A developer's .env must not hand the key back.
    code = "import dotenv; dotenv.load_dotenv = lambda *a, **k: None\n" + "".join(
        f"import {module}\n" for module in celery_app.conf.include
    )
    result = subprocess.run(
        [sys.executable, "-c", code],
        cwd=Path(__file__).resolve().parents[1],
        env=env,
        capture_output=True,
        text=True,
    )
    assert result.returncode == 0, result.stderr[-2000:]

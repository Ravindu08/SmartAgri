from datetime import datetime
from typing import Literal

from pydantic import BaseModel


class JobStatus(BaseModel):
    name: str
    status: Literal["never", "running", "unfinished", "ok", "failed"]
    last_started: datetime | None
    last_finished: datetime | None
    counts: dict[str, int] | None
    error: str | None
    next_run: datetime


class JobsRead(BaseModel):
    worker_running: bool
    quiet_minutes: int
    jobs: list[JobStatus]

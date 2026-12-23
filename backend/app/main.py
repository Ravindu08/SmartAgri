import asyncio
import logging
import math
from concurrent.futures import ThreadPoolExecutor
from contextlib import asynccontextmanager
from pathlib import Path

from dotenv import load_dotenv

logger = logging.getLogger(__name__)

load_dotenv(Path(__file__).resolve().parents[1] / ".env", override=True)

from fastapi import FastAPI, Request
from fastapi.encoders import jsonable_encoder
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles
from prometheus_client import REGISTRY
from slowapi import _rate_limit_exceeded_handler
from slowapi.errors import RateLimitExceeded
from slowapi.middleware import SlowAPIMiddleware

from app.api.auth import router as auth_router
from app.core import live
from app.core.cors import cors_origins
from app.core.limiter import limiter
from app.core.metrics import expose_metrics
from app.core.observability import RequestLog, init_error_tracking, setup_logging
from app.db.database import NulCharacterError, SessionLocal, ping
from app.routers.admin import router as admin_router
from app.routers.contact import router as contact_router
from app.routers.crop import router as crop_router
from app.routers.csp import router as csp_router
from app.routers.error_reports import router as error_reports_router
from app.routers.farm import router as farm_router
from app.routers.live import router as live_router
from app.routers.marketplace import router as marketplace_router
from app.routers.notifications import router as notifications_router
from app.routers.payments import router as payments_router
from app.routers.ratings import router as ratings_router
from app.services import (
    account_deletion,
    job_health,
    live_events,  # noqa: F401 — switches on the live-update hooks
)
from app.services.auth import ensure_admin_user
from app.services.job_metrics import JobCollector

setup_logging()
init_error_tracking("backend")  # before the app is built, so errors in it are seen


def _run_migrations() -> None:
    try:
        from alembic import command as alembic_command
        from alembic.config import Config

        ini = Path(__file__).resolve().parents[1] / "alembic.ini"
        cfg = Config(str(ini))
        cfg.set_main_option("script_location", str(Path(__file__).resolve().parents[1] / "alembic"))
        cfg.attributes["configure_logger"] = False  # keep the app's log setup
        alembic_command.upgrade(cfg, "head")
    except Exception as exc:
        logger.warning("[startup] migration warning: %s", exc, exc_info=True)


# ── Lifespan (replaces deprecated @app.on_event) ─────────────────────────────
@asynccontextmanager
async def lifespan(app: FastAPI):
    _run_migrations()
    db = SessionLocal()
    try:
        ensure_admin_user(db)
    except Exception as exc:
        logger.warning("[startup] admin user setup warning: %s", exc)
    try:
        account_deletion.purge_if_no_worker(db)
    except Exception as exc:
        db.rollback()
        logger.warning("[startup] account deletion warning: %s", exc)
    finally:
        db.close()
    listener = asyncio.create_task(live.listen())  # returns at once without Redis
    yield  # app runs here
    listener.cancel()


_cors_origins = cors_origins()

app = FastAPI(
    title="Smart Agribusiness Decision Support System API",
    description="Backend API for a Smart Agribusiness Decision Support System",
    version="3.0.0",
    lifespan=lifespan,
)

app.state.limiter = limiter
app.add_exception_handler(RateLimitExceeded, _rate_limit_exceeded_handler)


def _json_safe(obj):
    """Replace NaN/Infinity with a string so a value can always be echoed back."""
    if isinstance(obj, float) and not math.isfinite(obj):
        return str(obj)
    if isinstance(obj, dict):
        return {k: _json_safe(v) for k, v in obj.items()}
    if isinstance(obj, (list, tuple)):
        return [_json_safe(v) for v in obj]
    return obj


@app.exception_handler(RequestValidationError)
async def validation_exception_handler(request: Request, exc: RequestValidationError):
    """Return 422 for invalid input even when the input itself cannot be encoded.

    JSON permits NaN and Infinity, so a client can send them into any float
    field. FastAPI's default handler echoes the offending value back in the
    error's `input` field, and encoding NaN then raises -- turning a clean 422
    rejection into a 500. Scrub the values so the rejection survives.
    """
    # _json_safe first (removes NaN, which json.dumps rejects), then
    # jsonable_encoder (turns the ctx ValueError object into plain data).
    return JSONResponse(
        status_code=422,
        content={"detail": jsonable_encoder(_json_safe(exc.errors()))},
    )


@app.exception_handler(NulCharacterError)
async def nul_character_handler(request: Request, exc: NulCharacterError):
    return JSONResponse(status_code=422, content={"detail": "Text cannot contain a NUL character"})


app.add_middleware(SlowAPIMiddleware)
app.add_middleware(
    CORSMiddleware,
    allow_origins=_cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


# Added last, so it is outermost and sees every request, refused ones included.
app.add_middleware(RequestLog)
if expose_metrics(app):
    REGISTRY.register(JobCollector())


# Listing images are stored on disk (see marketplace_service._store_image)
_uploads_dir = Path(__file__).resolve().parents[1] / "uploads"
_uploads_dir.mkdir(exist_ok=True)
app.mount("/uploads", StaticFiles(directory=_uploads_dir), name="uploads")

app.include_router(auth_router, prefix="/auth", tags=["auth"])
app.include_router(farm_router)
app.include_router(crop_router)
app.include_router(marketplace_router)
app.include_router(payments_router)
app.include_router(admin_router)
app.include_router(contact_router)
app.include_router(csp_router)
app.include_router(error_reports_router)
app.include_router(live_router)
app.include_router(notifications_router, prefix="/api", tags=["notifications"])
app.include_router(ratings_router, prefix="/api", tags=["ratings"])


@app.get("/")
async def root() -> dict[str, str]:
    return {"message": "Smart Agribusiness Decision Support System API is running."}


HEALTH_TIMEOUT_SECONDS = 3.0
# Its own two threads: a hung database cannot use up the ones requests run on.
_health_pool = ThreadPoolExecutor(max_workers=2, thread_name_prefix="health")


@app.get("/health", response_model=dict[str, str])
async def health_check():
    """200 only when the database answers, so an outside check sees an outage.
    Redis is not checked: the app works without it."""
    # Not run_in_threadpool: it would wait for a hung connection despite the timeout.
    check = asyncio.get_running_loop().run_in_executor(_health_pool, ping)
    try:
        await asyncio.wait_for(check, HEALTH_TIMEOUT_SECONDS)
    except Exception as exc:
        logger.warning("Health check: no database (%s)", type(exc).__name__)
        return JSONResponse(status_code=503, content={"status": "unavailable"})
    return {"status": "ok"}


@app.get("/health/jobs", response_model=dict[str, str])
async def health_jobs():
    """200 while the hourly job keeps starting, 503 when the scheduler has stopped.
    For an outside uptime check, apart from /health: a stopped scheduler does not
    take the site down, so it must not make /health fail."""
    check = asyncio.get_running_loop().run_in_executor(_health_pool, job_health.check)
    try:
        fresh = await asyncio.wait_for(check, HEALTH_TIMEOUT_SECONDS)
    except Exception as exc:
        logger.warning("Jobs health: cannot tell (%s)", type(exc).__name__)
        return JSONResponse(status_code=503, content={"status": "unavailable"})
    if not fresh:
        return JSONResponse(status_code=503, content={"status": "stale"})
    return {"status": "ok"}

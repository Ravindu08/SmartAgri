"""The cultivation tracker. PostgreSQL, or memory when it is unavailable."""

import logging
import uuid as _uuid
from datetime import date as _date
from typing import Dict

from fastapi import APIRouter, Depends, HTTPException

from ml_service.auth import _require_owner, current_user_id
from ml_service.cultivation.tasks import _gen_cultivation_tasks
from ml_service.guidance.data import _localize_task, crop_guidance_db
from ml_service.schemas import StartCultivationRequest, TaskStatusUpdate

logger = logging.getLogger("smartagri")

router = APIRouter()

# ── Database (shared PostgreSQL at :5432) ─────────────────────────────────────
try:
    from sqlalchemy import select as _select
    from sqlalchemy.orm import Session as _OrmSession

    from app.db.database import NulCharacterError
    from app.db.database import SessionLocal as _SessionLocal
    from app.models.cultivation import CultivationSession as _CultivationSession
    from app.models.cultivation import CultivationTask as _CultivationTask
    from app.services.crop_service import get_crop_by_owner as _get_crop_by_owner
    from app.services.farm_service import get_farm_by_owner as _get_farm_by_owner

    _DB_AVAILABLE = True
    logger.info("[OK] Cultivation DB (PostgreSQL) connected")
except Exception as _db_err:
    _DB_AVAILABLE = False
    logger.warning(
        "[WARN] Cultivation DB unavailable: %s — sessions will be in-memory only", _db_err
    )

from app.utils.image_storage import ImageTooLargeError, InvalidImageError
from app.utils.image_storage import store_image as _store_task_photo

_cultivations_fallback: Dict[str, Dict] = {}


def _session_to_dict(session: "_CultivationSession") -> dict:
    tasks_dict = {}
    for task in session.tasks or []:
        tasks_dict[task.id] = _localize_task(
            {
                "id": task.id,
                "type": task.type,
                "title": task.title,
                "description": task.description or "",
                "why": task.why or "",
                "day": task.day,
                "scheduled_date": task.scheduled_date.isoformat(),
                "stage_id": task.stage_id,
                "stage_name": task.stage_name,
                "status": task.status,
                "photo": task.photo,
            }
        )
    return {
        "id": str(session.id),
        "user_id": str(session.user_id),
        "crop": session.crop,
        "crop_id": str(session.crop_id) if session.crop_id else None,
        "farm_id": str(session.farm_id) if session.farm_id else None,
        "planting_date": session.planting_date.isoformat(),
        "district": session.district,
        "created_at": session.created_at.date().isoformat() if session.created_at else None,
        "status": session.status,
        "tasks": tasks_dict,
    }


@router.post("/cultivation", status_code=201)
def start_cultivation(req: StartCultivationRequest, uid: str = Depends(current_user_id)):
    _require_owner(req.user_id, uid)
    crop_data = crop_guidance_db.get(req.crop)
    if crop_data is None:
        raise HTTPException(404, f"No guidance for crop: {req.crop}")

    try:
        task_list = _gen_cultivation_tasks(crop_data, req.planting_date)
    except ValueError as exc:
        raise HTTPException(400, f"Cannot build a task schedule: {exc}") from exc

    if not task_list:
        raise HTTPException(500, f"No cultivation activities defined for crop: {req.crop}")

    logger.info(
        "cultivation started | user=%s crop=%s tasks=%d", req.user_id[:8], req.crop, len(task_list)
    )

    if _DB_AVAILABLE:
        try:
            import uuid as _u

            db: "_OrmSession" = _SessionLocal()
            try:
                crop_uuid = _u.UUID(req.crop_id) if req.crop_id else None
                farm_uuid = _u.UUID(req.farm_id) if req.farm_id else None
                if farm_uuid and _get_farm_by_owner(db, farm_uuid, int(uid)) is None:
                    raise HTTPException(404, "Farm not found")
                if crop_uuid and _get_crop_by_owner(db, crop_uuid, int(uid)) is None:
                    raise HTTPException(404, "Crop not found")
                session_obj = _CultivationSession(
                    user_id=int(req.user_id),
                    crop=req.crop,
                    crop_id=crop_uuid,
                    farm_id=farm_uuid,
                    planting_date=_date.fromisoformat(req.planting_date),
                    district=req.district,
                    status="active",
                )
                db.add(session_obj)
                db.flush()
                for t in task_list:
                    db.add(
                        _CultivationTask(
                            id=f"{session_obj.id}-{t['id']}",
                            session_id=session_obj.id,
                            type=t["type"],
                            title=t["title"],
                            description=t.get("description", ""),
                            why=t.get("why", ""),
                            day=t["day"],
                            scheduled_date=_date.fromisoformat(t["scheduled_date"]),
                            stage_id=t["stage_id"],
                            stage_name=t["stage_name"],
                            status=t["status"],
                        )
                    )
                db.commit()
                db.refresh(session_obj)
                return _session_to_dict(session_obj)
            finally:
                db.close()
        except (HTTPException, NulCharacterError):
            raise
        except Exception as exc:
            # Not the memory fallback: a session kept there is lost, and the
            # list, which reads the database, would never show it.
            logger.exception("DB cultivation create failed: %s", exc)
            raise HTTPException(503, "Could not save the cultivation. Please try again.") from exc

    # ── fallback: in-memory ───────────────────────────────────────────────────
    session_id = str(_uuid.uuid4())
    session = {
        "id": session_id,
        "user_id": req.user_id,
        "crop": req.crop,
        "crop_id": req.crop_id,
        "farm_id": req.farm_id,
        "planting_date": req.planting_date,
        "district": req.district,
        "created_at": _date.today().isoformat(),
        "status": "active",
        "tasks": {
            f"{session_id}-{t['id']}": _localize_task({**t, "id": f"{session_id}-{t['id']}"})
            for t in task_list
        },
    }
    _cultivations_fallback.setdefault(req.user_id, {})[session_id] = session
    return session


@router.get("/cultivation/{user_id}")
def list_cultivations(user_id: str, uid: str = Depends(current_user_id)):
    _require_owner(user_id, uid)
    if _DB_AVAILABLE:
        try:
            db: "_OrmSession" = _SessionLocal()
            try:
                rows = (
                    db.execute(
                        _select(_CultivationSession)
                        .where(_CultivationSession.user_id == int(user_id))
                        .order_by(_CultivationSession.created_at.desc())
                    )
                    .unique()
                    .scalars()
                    .all()
                )
                return {"sessions": [_session_to_dict(r) for r in rows]}
            finally:
                db.close()
        except Exception as exc:
            logger.exception("DB cultivation list failed: %s", exc)

    sessions = list(_cultivations_fallback.get(user_id, {}).values())
    return {"sessions": sessions}


TERMINAL_TASK_STATUSES = ("done", "skipped")


def _derive_session_status(current: str, task_statuses) -> str:
    """Return what a session's status should be, given its tasks' statuses.

    A session is complete once every task has reached a terminal state, and
    drops back to active if a task is later reopened. 'abandoned' is a manual,
    final decision, so it is never recomputed away.
    """
    if current == "abandoned":
        return current
    statuses = list(task_statuses)
    if statuses and all(s in TERMINAL_TASK_STATUSES for s in statuses):
        return "completed"
    return "active"


@router.put("/cultivation/{user_id}/{session_id}/task/{task_id}")
def update_cultivation_task(
    user_id: str,
    session_id: str,
    task_id: str,
    body: TaskStatusUpdate,
    uid: str = Depends(current_user_id),
):
    _require_owner(user_id, uid)
    if body.status not in ("done", "skipped", "pending", "overdue"):
        raise HTTPException(400, "status must be: done | skipped | pending | overdue")

    if _DB_AVAILABLE:
        try:
            db: "_OrmSession" = _SessionLocal()
            try:
                import uuid as _u

                try:
                    s_uuid = _u.UUID(session_id)
                except ValueError:
                    raise HTTPException(404, "Session not found") from None
                session_obj = (
                    db.execute(
                        _select(_CultivationSession).where(
                            _CultivationSession.id == s_uuid,
                            _CultivationSession.user_id == int(user_id),
                        )
                    )
                    .unique()
                    .scalar_one_or_none()
                )
                if session_obj is None:
                    raise HTTPException(404, "Session not found")
                task_obj = db.execute(
                    _select(_CultivationTask).where(
                        _CultivationTask.id == task_id,
                        _CultivationTask.session_id == s_uuid,
                    )
                ).scalar_one_or_none()
                if task_obj is None:
                    raise HTTPException(404, "Task not found")
                task_obj.status = body.status
                if body.photo is not None:
                    task_obj.photo = _store_task_photo(body.photo)

                # Marking the last outstanding task closes the whole session.
                session_obj.status = _derive_session_status(
                    session_obj.status,
                    (t.status for t in session_obj.tasks or []),
                )
                db.commit()
                return _localize_task(
                    {
                        "session_status": session_obj.status,
                        "id": task_obj.id,
                        "type": task_obj.type,
                        "title": task_obj.title,
                        "description": task_obj.description or "",
                        "why": task_obj.why or "",
                        "day": task_obj.day,
                        "scheduled_date": task_obj.scheduled_date.isoformat(),
                        "stage_id": task_obj.stage_id,
                        "stage_name": task_obj.stage_name,
                        "status": task_obj.status,
                        "photo": task_obj.photo,
                    }
                )
            finally:
                db.close()
        except HTTPException:
            raise
        except ImageTooLargeError as exc:
            raise HTTPException(413, str(exc)) from exc
        except InvalidImageError as exc:
            raise HTTPException(400, str(exc)) from exc
        except Exception as exc:
            logger.exception("DB task update failed: %s", exc)

    # ── fallback ──────────────────────────────────────────────────────────────
    session = _cultivations_fallback.get(user_id, {}).get(session_id)
    if not session:
        raise HTTPException(404, "Session not found")
    task = session["tasks"].get(task_id)
    if not task:
        raise HTTPException(404, "Task not found")
    task["status"] = body.status
    if body.photo is not None:
        try:
            task["photo"] = _store_task_photo(body.photo)
        except ImageTooLargeError as exc:
            raise HTTPException(413, str(exc)) from exc
        except InvalidImageError as exc:
            raise HTTPException(400, str(exc)) from exc
    session["status"] = _derive_session_status(
        session.get("status", "active"),
        (t.get("status") for t in session["tasks"].values()),
    )
    return {"session_status": session["status"], **task}


@router.delete("/cultivation/{user_id}/{session_id}", status_code=204)
def abandon_cultivation(user_id: str, session_id: str, uid: str = Depends(current_user_id)):
    _require_owner(user_id, uid)
    if _DB_AVAILABLE:
        try:
            db: "_OrmSession" = _SessionLocal()
            try:
                import uuid as _u

                try:
                    s_uuid = _u.UUID(session_id)
                except ValueError:
                    raise HTTPException(404, "Session not found") from None
                session_obj = (
                    db.execute(
                        _select(_CultivationSession).where(
                            _CultivationSession.id == s_uuid,
                            _CultivationSession.user_id == int(user_id),
                        )
                    )
                    .unique()
                    .scalar_one_or_none()
                )
                if session_obj is None:
                    raise HTTPException(404, "Session not found")
                session_obj.status = "abandoned"
                db.commit()
                return
            finally:
                db.close()
        except HTTPException:
            raise
        except Exception as exc:
            logger.exception("DB cultivation abandon failed: %s", exc)

    # ── fallback ──────────────────────────────────────────────────────────────
    user_sess = _cultivations_fallback.get(user_id, {})
    if session_id not in user_sess:
        raise HTTPException(404, "Session not found")
    user_sess[session_id]["status"] = "abandoned"

"""The live-update socket (see app/core/live.py).

POST /api/ws-ticket, signed in, gives a one-time ticket. The browser opens /ws,
sends {"ticket": ...} first, and then only listens. The server closes with 4401
when the person may no longer listen; the browser may ask for a new ticket.
"""

import asyncio
import json

import anyio
from fastapi import APIRouter, Depends, Request, WebSocket, WebSocketDisconnect
from fastapi.concurrency import run_in_threadpool

from app.core import live
from app.core.cors import origin_allowed
from app.core.deps import get_current_user, get_db
from app.core.limiter import limiter, scaled
from app.models.user import User, UserRole

router = APIRouter()

CLOSE_UNAUTHORISED = 4401
CLOSE_BAD_ORIGIN = 4403
TICKET_WAIT_SECONDS = 10
# Under nginx's 60 s read timeout, and how late a missed sign-out can be noticed.
HEARTBEAT_SECONDS = 30


@router.post("/api/ws-ticket")
@limiter.limit(scaled("30/minute"))
def create_ws_ticket(request: Request, user: User = Depends(get_current_user)) -> dict[str, str]:
    return {"ticket": live.issue_ticket(user.id, user.token_version)}


def _check(websocket: WebSocket, user_id: int, token_version: int) -> bool | None:
    """None when this person may not listen, else whether they are an admin.

    Opens its own short session: a socket must never hold a database connection.
    """
    provider = websocket.app.dependency_overrides.get(get_db, get_db)
    sessions = provider()
    db = next(sessions)
    try:
        user = db.get(User, user_id)
        if (
            user is None
            or user.deleted_at is not None
            or user.is_suspended
            or user.must_change_password
            or user.token_version != token_version
        ):
            return None
        return user.role == UserRole.ADMIN
    finally:
        sessions.close()


async def _first_ticket(websocket: WebSocket) -> tuple[int, int] | None:
    try:
        text = await asyncio.wait_for(websocket.receive_text(), TICKET_WAIT_SECONDS)
        ticket = json.loads(text)["ticket"]
    except (TimeoutError, ValueError, KeyError, TypeError):
        return None
    if not isinstance(ticket, str) or len(ticket) > 100:
        return None
    return await run_in_threadpool(live.redeem_ticket, ticket)


async def _until_closed_by_browser(websocket: WebSocket) -> None:
    try:
        while True:
            await websocket.receive_text()  # nothing more is expected
    except (WebSocketDisconnect, RuntimeError):
        return


async def _forward(
    websocket: WebSocket, queue: asyncio.Queue, user_id: int, version: int, admin: bool
) -> None:
    loop = asyncio.get_running_loop()
    due = loop.time() + HEARTBEAT_SECONDS
    try:
        while True:
            try:
                message = await asyncio.wait_for(queue.get(), max(due - loop.time(), 0))
            except TimeoutError:
                message = {"type": "session.check"}
                due = loop.time() + HEARTBEAT_SECONDS
            if message["type"] == "session.check":
                # Also catches a sign-out whose signal never arrived.
                if await run_in_threadpool(_check, websocket, user_id, version) is not admin:
                    await websocket.close(CLOSE_UNAUTHORISED)
                    return
                message = {"type": "ping"}
            await websocket.send_json(message)
    except (WebSocketDisconnect, RuntimeError):  # the browser has gone
        return


@router.websocket("/ws")
async def live_socket(websocket: WebSocket) -> None:
    # CORS does not cover sockets, so another site's page is refused here.
    origin = websocket.headers.get("origin")
    if origin is not None and not origin_allowed(origin, websocket.headers.get("host")):
        await websocket.close(CLOSE_BAD_ORIGIN)
        return
    await websocket.accept()
    try:
        holder = await _first_ticket(websocket)
        admin = None
        if holder is not None:
            admin = await run_in_threadpool(_check, websocket, *holder)
        if admin is None:
            await websocket.close(CLOSE_UNAUTHORISED)
            return
        targets = [live.user_target(holder[0])] + ([live.ADMINS] if admin else [])
        queue = live.subscribe(*targets)
        try:
            await websocket.send_json({"type": "ready"})
            # Whichever side finishes first stops the other.
            async with anyio.create_task_group() as group:

                async def run(part, *args) -> None:
                    await part(*args)
                    group.cancel_scope.cancel()

                group.start_soon(run, _until_closed_by_browser, websocket)
                group.start_soon(run, _forward, websocket, queue, *holder, admin)
        finally:
            live.unsubscribe(queue)
    except WebSocketDisconnect:
        return

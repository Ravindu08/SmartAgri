"""Live updates: tell signed-in people that something changed.

A signal says only what kind of thing changed ({"type": "order.created"}). The
page then fetches it through the normal API, so permissions stay in one place.

With REDIS_URL, signals go through Redis pub/sub, so the worker's reach the
backend too. Without it, they stay inside this process: the backend runs as one
uvicorn process, and the pages still poll slowly.
"""

import asyncio
import json
import logging
import os
import secrets
import threading
import time

import redis
import redis.asyncio

logger = logging.getLogger(__name__)

ADMINS = "admins"
TICKET_SECONDS = 60
_QUEUE_SIZE = 100


def user_target(user_id: int) -> str:
    return f"user:{user_id}"


def _prefix() -> str:
    # Tests set their own, so a developer's open pages never see their signals.
    return os.getenv("SMARTAGRI_LIVE_PREFIX", "smartagri:live:")


_client: redis.Redis | None = None


def _redis() -> redis.Redis | None:
    global _client
    url = os.getenv("REDIS_URL")
    if not url:
        return None
    if _client is None:
        _client = redis.Redis.from_url(url, socket_connect_timeout=0.5, socket_timeout=0.5)
    return _client


# ── Sockets held by this process ──────────────────────────────────────────────
_subscribers: dict[str, set[tuple[asyncio.AbstractEventLoop, asyncio.Queue]]] = {}
_lock = threading.Lock()


def _put(queue: asyncio.Queue, message: dict) -> None:
    # A full queue means a stuck socket. Dropping is safe: it only says "look again".
    if not queue.full():
        queue.put_nowait(message)


def subscribe(*targets: str) -> asyncio.Queue:
    """Called from the event loop that will read the queue."""
    entry = (asyncio.get_running_loop(), asyncio.Queue(_QUEUE_SIZE))
    with _lock:
        for target in targets:
            _subscribers.setdefault(target, set()).add(entry)
    return entry[1]


def unsubscribe(queue: asyncio.Queue) -> None:
    with _lock:
        for target, entries in list(_subscribers.items()):
            entries -= {e for e in entries if e[1] is queue}
            if not entries:
                del _subscribers[target]


def deliver(target: str | None, message: dict) -> None:
    """Hand a message to this process's sockets (None: all of them). Any thread."""
    with _lock:
        if target is None:
            entries = set().union(*_subscribers.values())
        else:
            entries = set(_subscribers.get(target, ()))
    for loop, queue in entries:
        try:
            loop.call_soon_threadsafe(_put, queue, message)
        except RuntimeError:  # that socket's loop has already closed
            pass


def publish(target: str, message_type: str) -> None:
    """Never raises: a lost signal must not fail the request or job that caused it."""
    message = {"type": message_type}
    client = _redis()
    if client is not None:
        try:
            client.publish(_prefix() + target, json.dumps(message))
            return
        except redis.RedisError:
            logger.warning("Live update not sent through Redis", exc_info=True)
    deliver(target, message)


async def listen() -> None:
    """Pass Redis signals on to this process's sockets, for as long as it runs."""
    url = os.getenv("REDIS_URL")
    if not url:
        return
    prefix = _prefix()
    delay = 1
    lost = False
    while True:
        try:
            # No read timeout: a quiet channel is normal. The health check finds a
            # dead connection instead.
            client = redis.asyncio.Redis.from_url(
                url, socket_connect_timeout=2, socket_timeout=None, health_check_interval=30
            )
            async with client, client.pubsub() as pubsub:
                await pubsub.psubscribe(prefix + "*")
                if lost:  # signals may have been missed: tell every page to look
                    deliver(None, {"type": "resync"})
                    lost = False
                delay = 1
                async for item in pubsub.listen():
                    if item["type"] != "pmessage":
                        continue
                    target = item["channel"].decode()[len(prefix) :]
                    deliver(target, json.loads(item["data"]))
        except asyncio.CancelledError:
            raise
        except Exception:
            lost = True
            logger.warning("Live update listener lost Redis; trying again", exc_info=True)
            await asyncio.sleep(delay)
            delay = min(delay * 2, 30)


# ── One-time tickets ──────────────────────────────────────────────────────────
# A browser cannot put an Authorization header on a WebSocket. It asks for a
# ticket over HTTP and sends it as the socket's first message, never in the URL.
_tickets: dict[str, tuple[float, int, int]] = {}


def issue_ticket(user_id: int, token_version: int) -> str:
    ticket = secrets.token_urlsafe(32)
    client = _redis()
    if client is not None:
        try:
            client.set(
                f"{_prefix()}ticket:{ticket}", f"{user_id}:{token_version}", ex=TICKET_SECONDS
            )
            return ticket
        except redis.RedisError:
            logger.warning("Ticket kept in memory: Redis is unreachable", exc_info=True)
    now = time.monotonic()
    with _lock:
        for old in [t for t, (expires, _, _) in _tickets.items() if expires < now]:
            del _tickets[old]
        _tickets[ticket] = (now + TICKET_SECONDS, user_id, token_version)
    return ticket


def redeem_ticket(ticket: str) -> tuple[int, int] | None:
    """(user id, token_version) the first time, None ever after."""
    with _lock:
        held = _tickets.pop(ticket, None)
    if held is not None:
        expires, user_id, version = held
        return (user_id, version) if expires >= time.monotonic() else None
    client = _redis()
    if client is None:
        return None
    try:
        value = client.getdel(f"{_prefix()}ticket:{ticket}")
    except redis.RedisError:
        logger.warning("Could not read a ticket: Redis is unreachable", exc_info=True)
        return None
    if value is None:
        return None
    user_id, _, version = value.decode().partition(":")
    return int(user_id), int(version)

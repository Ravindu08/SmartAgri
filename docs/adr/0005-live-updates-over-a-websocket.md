# 0005. Live updates over a WebSocket

Date: 2026-12-10. Status: accepted.

## Context

Bells polled every 30 seconds and the trader pages every 8 to 15. The Marketplace did not poll at all, so an order or a
note appeared only after a reload.

## Decision

- One WebSocket per open page, `/ws`, on the backend. No new dependency: uvicorn already speaks WebSocket.
- A signal carries only a type. The page fetches the data through the normal API, so permission checks stay in one place.
- Signals come from SQLAlchemy session hooks after a successful commit, not from the routers, so a new way of saving
  cannot forget to send one.
- Redis pub/sub when `REDIS_URL` is set; otherwise inside the one backend process.
- The browser gets a one-time ticket over HTTP and sends it as the first message, so no token appears in a URL or log.
- Polling stays as the fallback, and slows to once a minute while connected.

## Consequences

- Statements that bypass the ORM send nothing; the slow poll covers them.
- A second backend process would need Redis.
- A lost signal is possible (Redis pub/sub keeps nothing); the page refetches after a reconnect and on the slow poll.

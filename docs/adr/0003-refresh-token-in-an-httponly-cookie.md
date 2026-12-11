# 0003 Refresh token in an httpOnly cookie

- **Status:** accepted
- **Date:** 2026-12-09
- **Phase:** 1b

## Context

Both tokens lived in `localStorage`, where any script that runs on the page (a compromised dependency, an XSS bug) can
read them. The refresh token is the dangerous one: it lasts seven days and mints new access tokens. The old design also
could not tell that a refresh token had been copied, because tokens were stateless JWTs.

## Decision

- **Refresh token:** an `httpOnly`, `Secure`, `SameSite=Lax` cookie named `smartagri_rt`, `Path=/auth`, seven days. The
  login and password-change answers no longer contain it. Scripts cannot read it.
- **Access token:** 15 minutes, kept only in a variable inside `services/api.ts`. `smartagri_user` (name, roles, no
  secret) stays in `localStorage` so pages can render without waiting. Because a reload clears the variable,
  `restoreSession()` runs before the app renders and fetches a new access token with the cookie. A refusal there
  forgets the user; no answer (offline) keeps it.
- **Rotation and reuse detection:** table `refresh_tokens` (`jti`, `user_id`, `family`, `used_at`, `expires_at`). A
  sign-in starts a family; each refresh marks the old token used and adds the next one to the family. A used token
  presented again within 10 seconds is two tabs refreshing together and is answered normally. After that it means a copy
  exists, so the family is deleted, `users.token_version` is raised (every device signs out) and the answer is 401.
- **Sign-out** (`POST /auth/logout`) ends the family on the server. A password change or reset deletes all of the user's
  tokens; the change gives the current device a new cookie. Expired rows are removed at each sign-in (no scheduler
  until phase 2).
- **CSRF:** a cookie is sent by the browser even when another site triggers the request, so `/auth/refresh` and
  `/auth/logout` require the header `X-Requested-With: smartagri`, which another site cannot add without a CORS
  preflight that the origin list refuses. When the browser sends `Origin`, it must be in `SMARTAGRI_CORS_ORIGINS` or
  equal the address the request was sent to (the live site and its API share one address, so no entry is needed there).
- **Local development:** use `localhost`, not `127.0.0.1`. The page and the API are on different ports of `localhost`
  (same site, so the cookie is sent); `127.0.0.1` against `localhost` is cross-site and the cookie is not.
  `SMARTAGRI_COOKIE_SECURE=false` exists for plain-http hosts that are neither `localhost` nor behind TLS.
- **Browser tests** sign in once per browser context, because a refresh cookie another context already used would count
  as reuse. `SMARTAGRI_RATE_LIMIT_MULTIPLIER` raises the sign-in limits for that; the app refuses to start with it when
  `SMARTAGRI_ENV=production`.

## Consequences

- Everyone is signed out once at deploy: tokens kept by the old version are ignored, and nobody has a cookie yet.
- The access token no longer survives a reload by itself; the page waits for one request before it renders.
- A stolen cookie works until its owner next refreshes, then the thief's copy triggers the family end. A stolen access
  token still works for up to 15 minutes. A script on the page can still call the API while the page is open; this
  change removes the long-lived secret, not XSS itself (the Content-Security-Policy work in this phase narrows that).
- The ML service never checked tokens, so it is unchanged.

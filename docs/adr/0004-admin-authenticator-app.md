# 0004 Authenticator app (TOTP) for admin accounts

- **Status:** superseded by [0007](0007-no-second-sign-in-step.md)
- **Date:** 2026-12-09
- **Phase:** 1b

## Context

An admin account can read and delete every user's data. A password alone (stolen, guessed, or reused from another site)
should not be enough to open it. The admin's e-mail and password stay in the environment (`ADMIN_EMAIL`,
`ADMIN_PASSWORD`); this adds a second step on top without changing that.

## Decision

- **Opt-in per admin, not forced.** An admin turns it on from **Admin > Security** (`/admin/security`). Nothing changes
  for an admin who has not enrolled, so deploying this cannot lock anyone out, and the browser-test admin keeps working.
  Any admin can enrol; there is no "required" setting.
- **Standard TOTP:** 6 digits, 30-second steps, SHA-1 (what authenticator apps expect), one step of drift either side.
  A step that was already accepted is refused, so a code cannot be used twice.
- **Two-step sign-in.** `POST /auth/login` with a right password for an enrolled admin returns `{mfa_required, mfa_token}`
  and **no access token and no cookie**. The `mfa_token` is a 5-minute JWT of its own type (`mfa`): the API refuses it as
  an access token and as a refresh token. `POST /auth/login/mfa` takes it with a code and completes the sign-in. The
  token dies with a password change or a suspension.
- **Lock after wrong codes:** five wrong codes lock the code step for five minutes (stored per admin, so a new pending
  token does not reset it); both endpoints are also rate limited.
- **Recovery codes:** ten, shown once when TOTP is switched on, stored only as Argon2 hashes, each usable once, accepted
  in place of a 6-digit code.
- **Secret storage:** the TOTP secret is stored encrypted (Fernet) with a key derived from `SECRET_KEY`, so a database
  dump alone does not reveal it. The owner chose this over a separate key to avoid one more live setting.
  **Consequence:** changing `SECRET_KEY` makes enrolled secrets unreadable, so enrolled admins cannot get past the code
  step until `backend/scripts/reset_admin_mfa.py <email>` removes their authenticator; they then enrol again. This is
  also the recovery path for a lost phone with no recovery codes left (run on the server that holds the database).
- **Separate tables** (`admin_mfa`, `admin_recovery_codes`, migration `t0u1v2w3x4y5`), not columns on `users`, so
  `ensure_admin_user` (which only creates a missing admin) and the user serialiser can never touch or leak them.
- **Turning it off** needs the password and a current code or recovery code.
- **QR code** is drawn as inline SVG by the page (library `qrcode`, used only for its matrix): no HTML is injected and
  no `data:` image is made, so the later Content-Security-Policy needs no `img-src data:`.

## Consequences

- Rolling out to the live site: deploy, then the owner enrols their own admin while present, saves the recovery codes,
  and signs in once with a code before leaving the page. Claude never enrols the real admin.
- A lost phone plus lost recovery codes needs shell access to the server. That is deliberate: there is no e-mail reset,
  because that would make the e-mail account the weak link.
- Not covered yet: trusted devices ("remember this browser"), TOTP for non-admin accounts.

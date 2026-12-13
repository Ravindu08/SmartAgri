# 0007 No second sign-in step

- **Status:** accepted
- **Date:** 2026-12-12
- **Supersedes:** 0004

## Context

ADR 0004 added an optional authenticator-app (TOTP) step for admin accounts.

## Decision

Remove it. The owner does not want two-factor sign-in in this project. An admin signs in with e-mail and password,
like every other account.

## Consequences

- A stolen or guessed admin password is enough to open the admin panel. Sign-in rate limits and the environment-only
  admin password are what protect it.
- Migration `y5z6a7b8c9d0` drops `admin_mfa` and `admin_recovery_codes`. Migration `t0u1v2w3x4y5` stays, because the
  chain runs through it.

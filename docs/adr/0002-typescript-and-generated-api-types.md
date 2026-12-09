# 0002 TypeScript start and generated API types

- **Status:** accepted
- **Date:** 2026-12-09
- **Phase:** 1

## Context

The frontend is 78 `.jsx` files and 27 `.js` files with no types. A renamed or removed field in the API only showed up
when a page broke. Rewriting everything in TypeScript at once would touch every page the team is working on.

## Decision

- TypeScript is added with `allowJs` and `checkJs: false`, so the existing JavaScript keeps working and is not checked.
  Files move to `.ts` and `.tsx` in small steps; this step covers `services/`, `utils/` and `context/`.
- The shapes of API requests and responses are **generated from the two FastAPI apps' OpenAPI schemas** with
  `openapi-typescript` (`npm run gen:api`, output in `frontend/src/types/`, committed). `scripts/dump_openapi.py` builds
  the apps in memory, so no server, database, model file or `.env` is needed.
- CI runs `npm run typecheck` (`tsc --noEmit`), and regenerates the types and fails if they differ from the committed
  files, so the front end and the API cannot drift apart.
- The ML service declares no response models for its cultivation endpoints, so those shapes are written by hand in
  `utils/cultivationApi.ts` and marked as such. Adding response models to the service would let them be generated too.
- TypeScript 5.9 is pinned: `typescript-eslint` 8 and `openapi-typescript` 7 do not accept 6 or 7 yet.

## Consequences

- Pages written in JavaScript get no type errors yet. They gain checking as they move to `.tsx`, together with React Hook
  Form and Zod for forms.
- Changing a backend schema means running `npm run gen:api` and committing the result.
- Several backend endpoints (email verification, password reset, notifications read, feedback submit) have no response
  model, so their small result types are written by hand in `services/api.ts` and marked as such. Adding `response_model`
  to them would let FastAPI generate these too, but it also filters what the endpoint returns, so that is a separate,
  tested change.
- The generic admin helper `adminRequest<T>` returns `unknown` until a page passes the type it expects.

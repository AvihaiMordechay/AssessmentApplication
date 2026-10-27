# Phase 1 — Project foundation and development infrastructure

## 1. Objective and scope

Create a monorepo that runs a React client and a NestJS server locally, connects the server to PostgreSQL, and gives every later phase a shared place for types and validation.

This phase includes:

- npm workspaces for `Client/`, `Server/`, and `Shared/`
- TypeScript strict mode, ESLint, and Prettier
- a Vite React app with Hebrew RTL document setup
- a NestJS app with `GET /api/v1/health`
- Prisma wired to local PostgreSQL, with a connection check and no domain tables yet
- Docker Compose for PostgreSQL
- environment files that keep secrets out of git
- a root README with the local run steps

This phase excludes Cognito, S3, clinical tables, screens beyond a foundation shell, Claude, and AWS deployment. Domain migrations belong to [02-database-schema.md](02-database-schema.md).

## 2. Specification requirements

- Spec §11.1 and §11.2: React + TypeScript client, NestJS + TypeScript server, PostgreSQL, Prisma, REST over HTTPS.
- Spec §9.3: secrets are not stored in source code.
- Spec §9.5: the interface is Hebrew and RTL. This phase sets `lang="he"` and `dir="rtl"` only. Visual design starts with the first real screen in phase 3.
- Spec §11.3 hosting is not built here. Local Docker stands in for RDS.

Master-plan decisions that bind this phase: [00-master-plan.md](00-master-plan.md) sections 5 and 5.5.

## 3. Prerequisites and dependencies

- Phase 0, this planning set.
- Node.js 22 LTS and Docker available on the developer machine.
- No earlier application phase.

Later phases depend on this layout. Do not rename `Client/`, `Server/`, or `Shared/` afterward.

## 4. Architecture and design decisions

**Decision.** Use the existing empty `Client/` and `Server/` directories. Add `Shared/` at the repository root.

**Decision.** npm workspaces, one lockfile. Scripts at the root start both apps.

**Decision.** Vite for the client. The NestJS CLI for the server. Prisma lives in `Server/prisma`.

**Decision.** TypeScript `strict`, `noImplicitAny`, `exactOptionalPropertyTypes` where the Nest and Vite configs allow it. Shared code compiles to types that both apps consume through the workspace package name `@assessment/shared`.

**Recommendation.** ESLint flat config plus Prettier. Format on save is a developer setting, not a required hook. A `npm run lint` and `npm run format:check` script is required.

**Recommendation.** The phase 1 Prisma schema contains the generator and datasource only. `HealthService` runs `SELECT 1`. Phase 2 adds models and the first migration. This avoids a throwaway migration.

**Recommendation.** PostgreSQL 16 in Compose, database name `assessment`, user and password only in `.env`. The Compose file publishes `localhost:5432`.

**Recommendation.** Client calls the API with `credentials: "include"` from the first fetch wrapper, even though phase 1 has no cookie yet. Base URL comes from `VITE_API_BASE_URL`.

**Recommendation.** CORS in phase 1 allows `CLIENT_ORIGIN` only. No `*` origin.

The health response is:

```json
{ "status": "ok", "database": "up" }
```

If the database is unreachable, return `503` with `code: "DATABASE_UNAVAILABLE"`.

## 5. Implementation tasks

1. Add a root `package.json` with workspaces `Client`, `Server`, and `Shared`, and scripts `dev`, `lint`, `format`, `format:check`, `typecheck`, and `test`.
2. Add `.nvmrc` with `22`, `.editorconfig`, and a `.gitignore` that ignores `node_modules`, `dist`, `.env`, coverage, and Prisma generated clients that should be generated locally. Do not ignore `package-lock.json`.
3. Create `Shared/` with a package entry that exports a `HealthResponse` type and the error envelope type from the master plan. No clinical enums yet; phase 2 adds those.
4. Scaffold NestJS in `Server/` with `AppModule`, a global prefix `api`, a URI version `1` or a controller path `v1`, and `HealthController`.
5. Add Prisma with `schema.prisma` limited to generator and datasource. Generate the client. Add `PrismaService` that connects on module init and disconnects on destroy.
6. Implement the health query and the `503` path.
7. Add `ValidationPipe` globally with whitelist and transform, even though no body exists yet.
8. Add an exception filter that emits `{ code, message, details }`. Unknown errors return `500` and `code: "INTERNAL_ERROR"` without a stack in the body.
9. Scaffold Vite React in `Client/` with `index.html` set to `lang="he"` and `dir="rtl"`. Render a temporary shell that requests `/api/v1/health` and shows the Hebrew words for connected or unavailable. This shell is replaced by the login screen in phase 3.
10. Add the fetch wrapper in `Client/src/api/client.ts`. It reads `VITE_API_BASE_URL`, sends credentials, and parses the error envelope.
11. Add ESLint and Prettier at the root, covering all three packages. Ban explicit `any` as an error.
12. Add `docker-compose.yml` for PostgreSQL 16 with a named volume and a healthcheck.
13. Add `Server/.env.example` and `Client/.env.example` with the variables in section 8. Add a short comment that real `.env` files are not committed.
14. Write the root `README.md`: prerequisites, copy env files, start Compose, install, migrate note ("no domain migration until phase 2"), `npm run dev`, and the health URL.
15. Run install, Compose, both apps, lint, and typecheck. Fix failures before leaving the phase.

## 6. Expected files and modules

```text
package.json
package-lock.json
.nvmrc
.editorconfig
.gitignore
docker-compose.yml
README.md
Shared/package.json
Shared/tsconfig.json
Shared/src/index.ts
Shared/src/api-error.ts
Client/package.json
Client/tsconfig.json
Client/vite.config.ts
Client/index.html
Client/.env.example
Client/src/main.tsx
Client/src/App.tsx
Client/src/vite-env.d.ts
Client/src/api/client.ts
Server/package.json
Server/tsconfig.json
Server/nest-cli.json
Server/.env.example
Server/prisma/schema.prisma
Server/src/main.ts
Server/src/app.module.ts
Server/src/prisma/prisma.service.ts
Server/src/prisma/prisma.module.ts
Server/src/health/health.controller.ts
Server/src/health/health.service.ts
Server/src/common/api-exception.filter.ts
```

Names may shift slightly to match the NestJS CLI layout. The responsibilities should not.

## 7. API contracts

### `GET /api/v1/health`

- Auth: none.
- Success `200`: `{ "status": "ok", "database": "up" }`.
- Failure `503`: `{ "code": "DATABASE_UNAVAILABLE", "message": "Database is unavailable.", "details": {} }`.
- No request body. No query parameters.

No other routes in this phase. The exception filter is part of the contract for every later route.

## 8. Data model

No domain tables.

`Server/prisma/schema.prisma` contains:

- `provider = "prisma-client-js"`
- `datasource db` with `provider = "postgresql"` and `url = env("DATABASE_URL")`

Environment variables:

| Variable | Where | Required in phase 1 | Notes |
| --- | --- | --- | --- |
| `DATABASE_URL` | Server | Yes | Local Compose URL. Never committed. |
| `PORT` | Server | Yes | Default `3000` in the example file. |
| `CLIENT_ORIGIN` | Server | Yes | For example `http://localhost:5173`. |
| `NODE_ENV` | Server | Yes | `development` locally. |
| `VITE_API_BASE_URL` | Client | Yes | For example `http://localhost:3000`. Public. No secrets. |

Reject startup if `DATABASE_URL` or `CLIENT_ORIGIN` is missing. A small env schema in the server, using Zod, is the right place. Do not print the URL in logs; print that the database configuration is present.

## 9. UI behavior

One temporary screen:

- Document direction RTL, language Hebrew.
- A short status line: the API is reachable and the database is up, or it is not.
- Loading state while the request is in flight.
- Error state that shows a Hebrew sentence, not a stack trace.

No navigation, no login form, and no clinical layout yet. Do not spend time matching Figma in this phase.

## 10. Security and privacy

- `.env` is gitignored. `.env.example` contains placeholders only.
- The client bundle must not contain `DATABASE_URL` or any future API key. Review the Vite env prefix: only `VITE_` variables are exposed, and the only one is the API base URL.
- CORS is restricted to `CLIENT_ORIGIN`.
- The `500` body has no stack and no SQL.
- Health does not return version numbers of internal packages or the database host.
- HTTPS is not terminated locally. Production TLS is phase 11. The cookie flags that require `Secure` are introduced with authentication, not faked here.

## 11. Testing strategy

- Unit: the exception filter maps an `HttpException` to the envelope and hides unexpected errors.
- Unit: env parsing fails when `DATABASE_URL` is absent.
- Integration: with Compose running, `GET /api/v1/health` returns `200`. A second test can point Prisma at a closed port and expect `503`, if that can be done without slowing the suite too much. If it cannot, the `503` branch is covered by mocking `PrismaService`.
- Client: a small test that the Hebrew shell renders the loading label. Full browser verification of the health call is done manually in this phase and recorded in the README as the check the developer runs.
- Run `npm run typecheck` and `npm run lint`.

Jest or Vitest is acceptable. Use one runner per package and invoke both from the root `test` script. Recommendation: Jest for NestJS, Vitest for the client and `Shared/`.

## 12. Definition of done

- `docker compose up -d` starts PostgreSQL, and the server logs that it connected.
- `npm run dev` serves the client and the API together.
- Opening the client shows a Hebrew RTL page whose status matches a live `GET /api/v1/health`.
- Stopping PostgreSQL, or using a bad `DATABASE_URL`, makes health return `503` with the error envelope and the page shows the failure sentence.
- `npm run lint`, `npm run format:check`, and `npm run typecheck` pass.
- `git status` does not show `.env` files.
- The README is enough for a new developer to reach the health page without asking for missing steps.
- No domain tables and no clinical screens were added.

## 13. Risks and open decisions

- Prisma versions move quickly. Pin the version chosen on the day of implementation in `package.json`. Do not chase a newer major during this phase.
- Port `5432` may already be in use. The README should say how to change the host port and `DATABASE_URL` together.
- `exactOptionalPropertyTypes` can fight generated Nest decorators. If it blocks the scaffold, turn it off for `Server/` only and record that in the server `tsconfig` comment. Keep it on for `Shared/`.
- No product decisions are open in this phase.

# מַאֲרָג

Hebrew RTL workspace for psychological assessment. This repository has a React client, a NestJS API, shared contracts, local PostgreSQL, and the Phase 2 domain schema. There are no clinical screens yet.

## Prerequisites

- [nvm](https://github.com/nvm-sh/nvm) and Node.js 22.12 or newer. Prisma ORM 7.10 rejects Node 23 and any Node 22 older than 22.12.
- PostgreSQL. Docker Compose is the usual way. This computer already uses port 5432, so the steps below use a local database on port 5433.

## Run the project

Open a new terminal. `nvm` is loaded there automatically.

```bash
cd /Users/avihaimor/Desktop/Avihai-Codes/AssessmentApplication
nvm use
```

`nvm use` reads `.nvmrc` and switches this terminal to Node 22. Check with `node -v`. You want `v22.23.4` or another 22.12+ release.

Start the database if it is not already running:

```bash
/Applications/Postgres.app/Contents/Versions/latest/bin/pg_ctl \
  -D /tmp/assessment-pg -l /tmp/assessment-pg.log -o "-p 5433" start
```

That starts the local PostgreSQL 16 data folder and listens on port 5433, which is the port in `Server/.env`. If the message says the server is already running, continue. This folder is in `/tmp`, so a reboot removes it.

Then start the API and the client together:

```bash
npm install
npm run dev
```

`npm install` is only needed the first time, or after dependencies change. `npm run dev` builds the shared package, generates the Prisma client, and starts both apps.

- Client: http://localhost:5173
- API health check: http://localhost:3000/api/v1/health

A healthy API returns `{ "status": "ok", "database": "up" }`. The page is a temporary Hebrew shell. The login screen replaces it in a later phase.

To run them in two terminals instead, use `nvm use` in each terminal, then:

```bash
npm run dev -w @assessment/server
```

```bash
npm run dev -w @assessment/client
```

The server listens on port 3000. The client listens on port 5173.

## Database

`Server/.env` and `Client/.env` are already created and are not committed. The example files are the templates. The server URL is:

```text
DATABASE_URL=postgresql://assessment:assessment@localhost:5433/assessment
```

Port 5432 on this computer belongs to another PostgreSQL install, so this project uses 5433. When Docker is available, you can use Compose instead: change the host port in `docker-compose.yml` to `"5433:5432"`, keep the same `DATABASE_URL`, and run `docker compose up -d`. The container's own port stays 5432. Only the published host port and `DATABASE_URL` have to match.

Apply the Phase 2 migration and seed the test catalog from `Server/`:

```bash
cd Server
npx prisma migrate deploy
npx prisma db seed
```

`migrate deploy` applies the existing migration to the `assessment` database in `DATABASE_URL`. `db seed` upserts the eight catalog rows. Running the seed again does not add rows.

Schema integrity tests use a separate database named `assessment_test`. Do not point reset or other destructive Prisma commands at `assessment`.

The server logs `Database configuration is present.` and `Connected to the database.` It does not print `DATABASE_URL`.

## Manual check

With `npm run dev` running and the database up:

1. Open http://localhost:5173. The page is Hebrew and right to left. The status line should say the system is connected.
2. Open http://localhost:3000/api/v1/health and confirm `{ "status": "ok", "database": "up" }`.
3. Stop the database. With the local cluster, run `pg_ctl -D /tmp/assessment-pg stop`. With Compose, run `docker compose stop`. Reload the client. The page should show `השירות אינו זמין.` and the health URL should return `503` with `code` `DATABASE_UNAVAILABLE`.
4. Start the database again before continuing.

## Checks

```bash
npm run lint
npm run format:check
npm run typecheck
npm test
```

`npm test` expects the database in `Server/.env` to be running. The integration test calls `GET /api/v1/health`.

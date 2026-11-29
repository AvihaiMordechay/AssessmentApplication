
Hebrew RTL workspace for psychological assessment. This repository has a React client, a NestJS API, shared contracts, local PostgreSQL, and the Phase 2 domain schema. Sign-in is a Hebrew login form. The patient list after login is still an empty shell.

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

A healthy API returns `{ "status": "ok", "database": "up" }`. The client opens on a Hebrew login form. After login, `/patients` shows an empty list.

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

## Authentication

The development Cognito user pool is in `eu-central-1`. Self-registration is off. An administrator creates users in that pool. This repository does not contain the pool id or the client id. Put `COGNITO_REGION`, `COGNITO_USER_POOL_ID`, `COGNITO_CLIENT_ID`, and `COGNITO_CLIENT_SECRET` in `Server/.env` only. Do not add Cognito variables to the client.

The pool access token lasts 1 hour and the refresh token lasts 1 day. Leave both lifetimes as they are. Password policy belongs to Cognito. The application does not copy those rules into its own validation. The application session lasts 24 hours.

Login and both forgot-password routes share an in-memory limit of 10 attempts per IP per 15 minutes. That counter lives in one server process. Another process does not see it.

The test user must have a permanent password. Set it with `admin-set-user-password --permanent`, or the console equivalent of a permanent password. Read the pool id from `COGNITO_USER_POOL_ID` in `Server/.env`. Do not commit the password.

```bash
aws cognito-idp admin-set-user-password \
  --region eu-central-1 \
  --user-pool-id "$COGNITO_USER_POOL_ID" \
  --username therapist@example.com \
  --password 'replace-with-the-permanent-password' \
  --permanent
```

An administrator temporary password makes Cognito return `NEW_PASSWORD_REQUIRED`, and this phase has no screen for that challenge.

`Server/.env` also needs `SESSION_ENCRYPTION_KEY` and `COOKIE_SECURE`. `SESSION_ENCRYPTION_KEY` is base64 that decodes to 32 bytes. Generate one with `node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"`. Local HTTP uses `COOKIE_SECURE=false`. These values stay out of git.

## Manual check

With `npm run dev` running, the database up, and a Cognito user that has a permanent password:

1. Open http://localhost:5173. The page is Hebrew and right to left. The form has email, password, שכחתי סיסמה, and כניסה למערכת. It has no זכור אותי checkbox.
2. Open http://localhost:3000/api/v1/health with no cookie. It returns `{ "status": "ok", "database": "up" }`.
3. Open http://localhost:5173/patients while logged out. The browser ends on `/login`.
4. Sign in. The shell shows the user's name and מאובחנים. The page says עדיין אין מאובחנים.
5. Reload the page. The session remains.
6. Quit the browser and open it again, then open http://localhost:5173/patients. The session remains until logout or 24 hours after login. Closing the browser does not call logout.
7. Log out. The login screen returns, and `/patients` redirects to `/login`.
8. Submit a wrong password. The form says the email or password is wrong, and the password field is cleared.
9. Open שכחתי סיסמה, request a code, and set a new password. The page does not say whether the email exists. A password Cognito rejects says the new password was not accepted, and it does not list character rules.

With the database stopped, `GET /api/v1/health` returns `503` with `code` `DATABASE_UNAVAILABLE`. Start the database again before continuing. With the local cluster, stop it with `pg_ctl -D /tmp/assessment-pg stop`. With Compose, run `docker compose stop`.

## Checks

```bash
npm run lint
npm run format:check
npm run typecheck
npm test
```

`npm test` expects the database in `Server/.env` to be running. The integration tests call `GET /api/v1/health` and the auth routes. Auth route tests use a fake Cognito provider and remove the `therapist@example.com` user they create when that user has no patients.

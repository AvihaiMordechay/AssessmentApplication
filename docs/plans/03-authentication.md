# Phase 3 — Authentication and user management

## 1. Objective and scope

Let an administrator-created user log in and log out, keep a session across screens, and keep every later API behind that session.

This phase includes:

- Amazon Cognito user pool settings for a development pool
- a custom login form that matches Figma screen 01, including remember-me and forgot password
- NestJS exchanging the password with Cognito and setting an httpOnly session cookie
- logout, session refresh, and an auth guard
- creating the local `User` row on first successful login
- a Hebrew patient-list placeholder that is reachable only when logged in
- tests for success, bad password, expired session, and a guarded route

This phase excludes patient CRUD, file upload, roles, and public registration. The patient list is an empty authorized shell so the route guard can be verified. Phase 4 replaces the empty state with real rows.

## 2. Specification requirements

- Spec §3.1.1 login with a password, then the main screen.
- Spec §3.1.2 logout from any screen, then the login screen.
- Spec §3.1.3 no self-registration. An administrator creates users outside the product, in Cognito. Every successful login has full access. No roles.
- Spec §3.1.4 the session survives navigation and ends on logout, browser close, or expiry.
- Spec §5.1 login screen: email, password, submit, error, retry. Figma also shows remember-me, forgot password, and a support line.
- Spec §9.3 passwords are not stored in the application database. Secrets stay out of source and out of the browser bundle.
- Spec §9.5 Hebrew RTL.
- Master plan sections 5.2, 5.6, and 9. Email is the login identifier. The post-login screen is the patient list.

## 3. Prerequisites and dependencies

- Phase 1 app shell and exception filter.
- Phase 2 `User` table and migration applied.
- A development Cognito user pool, or `cognito-local` if the team does not want an AWS account yet. Recommendation: a real development user pool in AWS, because `cognito-local` drifts from Cognito's forgot-password flow. If AWS is not available, implement the same `AuthProvider` interface against `cognito-local` and keep the production pool for phase 11.
- One administrator-created user in that pool. The README says how to create it with the AWS console or CLI. The application has no user-admin screen.

Phase 4 and every later feature phase depend on the guard and `GET /api/v1/me`.

## 4. Architecture and design decisions

**Decision.** The browser never talks to Cognito. `POST /api/v1/auth/login` receives email and password over HTTPS. The server calls Cognito `InitiateAuth` with `USER_PASSWORD_AUTH` or `USER_SRP_AUTH`. Recommendation: `USER_SRP_AUTH` so the server does not need the pool's client secret in a way that also stores the raw password in logs. The password must not be logged in either mode.

**Decision.** Cognito holds the password. The `User` table stores `authProviderId` (`sub`), name, and email only.

**Decision.** Self-service sign-up is disabled on the pool. The app client does not have a sign-up call.

**Decision.** After Cognito accepts the password, the server upserts `User` by `sub` and sets an httpOnly cookie. The cookie value is a random session id. Server-side session state stores the Cognito refresh token encrypted at rest in the session store.

**Recommendation.** Session store is a `Session` table added in a small follow-up migration in this phase: `id`, `userId`, `refreshTokenEncrypted`, `expiresAt`, `rememberMe`, `createdAt`. Encrypt with `SESSION_ENCRYPTION_KEY` from the environment, AES-256-GCM. Do not put the refresh token in the cookie. The cookie holds only the session id.

This table is an implementation detail the specification does not list. It is required because the alternative, a Cognito token in `localStorage`, exposes the session to any script that runs in the page.

**Recommendation.** Cookie name `assessment_session`. Flags: `HttpOnly`, `Secure` in production, `SameSite=Lax`, `Path=/`. In local HTTP development, `Secure` is off. A configuration flag `COOKIE_SECURE` makes that explicit.

**Recommendation.** Lifetimes from the master plan: access token 1 hour, refresh 8 hours, remember-me 7 days. The server refreshes the Cognito access token when it is within five minutes of expiry, during an authenticated request. If refresh fails, clear the cookie and return `401` with `code: "SESSION_EXPIRED"`.

**Recommendation.** Forgot password uses Cognito's forgot-password and confirm-forgot-password APIs through two endpoints. The UI copy is Hebrew. This does not create users.

**Recommendation.** "Remember me" unchecked means the cookie is a session cookie (no `Max-Age`) and the server session expires after 8 hours. Checked means `Max-Age` of 7 days and the longer refresh lifetime.

**Decision.** Closing the browser: the client calls `POST /api/v1/auth/logout` with `keepalive: true` from `pagehide` when remember-me is off. When remember-me is on, closing the tab does not log the user out. The server-side lock release for that behavior is phase 4; this phase only ends the session in the non-remembered case.

**Decision.** There is no role field. `AuthGuard` checks that a session exists and attaches `request.user`. Every guarded route is available to every authenticated user.

**Recommendation.** Login responses are generic. Wrong password, unknown user, and disabled user all return `401` and `code: "INVALID_CREDENTIALS"`. Cognito's detailed error stays in the server log without the email if the log policy in phase 11 is already applied; until then, log the Cognito error name, not the password, and not the full email. Log a hash of the email if correlation is needed.

## 5. Implementation tasks

1. Add the Cognito settings in section 10 to the development pool checklist in the README. Do not commit the pool id as if it were a secret, but do commit it only through `.env`. Pool id and client id are identifiers; the client secret, if the app client has one, is a secret.
2. Add `Session` model and migration `auth_sessions`.
3. Add `AuthModule`, `CognitoAuthProvider`, `SessionService`, `AuthController`, and `AuthGuard`.
4. Implement login, logout, forgot-password request, forgot-password confirm, and `GET /api/v1/me`.
5. Upsert `User` on login from the Cognito ID token claims `sub`, `email`, and `name`. If `name` is missing, store the email local-part only as a display fallback and document it. Do not fail login for a missing name.
6. Add the exception mapping: invalid credentials `401`, expired session `401`, Cognito throttling `429` with `code: "AUTH_RATE_LIMITED"`.
7. Apply `AuthGuard` globally and mark health, login, and forgot-password routes `@Public()`.
8. Add CSRF protection: state-changing requests must include header `X-Assessment-Request: 1`. The fetch wrapper sends it. Requests without it on `POST`, `PATCH`, `PUT`, and `DELETE` return `403` with `code: "CSRF_HEADER_MISSING"`. GET requests do not require it.
9. Build the login screen from section 9. Wire remember-me and forgot password.
10. After login, navigate to `/patients`. The placeholder lists no rows and shows the Hebrew empty copy from Figma's tone: no cases yet. Include logout in the header.
11. Unauthenticated visits to `/patients` redirect to `/login`. Authenticated visits to `/login` redirect to `/patients`.
12. Add the tests in section 11. Use a fake `AuthProvider` in unit tests. One integration test may hit `cognito-local` or be skipped when `COGNITO_USER_POOL_ID` is unset. Do not skip the fake-provider tests.
13. Manually log in with the development user, refresh the browser, confirm the session remains, log out, and confirm `/patients` redirects.

## 6. Expected files and modules

```text
Server/prisma/migrations/<timestamp>_auth_sessions/migration.sql
Server/src/auth/auth.module.ts
Server/src/auth/auth.controller.ts
Server/src/auth/auth.service.ts
Server/src/auth/auth.guard.ts
Server/src/auth/cognito-auth.provider.ts
Server/src/auth/session.service.ts
Server/src/auth/public.decorator.ts
Server/src/auth/current-user.decorator.ts
Server/src/auth/csrf.guard.ts
Client/src/auth/LoginPage.tsx
Client/src/auth/ForgotPasswordPage.tsx
Client/src/auth/RequireAuth.tsx
Client/src/patients/PatientsPlaceholderPage.tsx
Client/src/app/router.tsx
Shared/src/auth.ts
```

Update `.env.example` files. Do not add Cognito variables to the client.

## 7. API contracts

### `POST /api/v1/auth/login`

Body:

```json
{ "email": "therapist@example.com", "password": "secret", "rememberMe": false }
```

- Email is a valid email, max 254 characters. Password is a non-empty string, max 256 characters. `rememberMe` is boolean.
- Success `200`: `{ "user": { "id": "uuid", "name": "…", "email": "…" } }` and `Set-Cookie`.
- Failure `401`: `INVALID_CREDENTIALS`.
- Failure `429`: `AUTH_RATE_LIMITED`.
- The response body contains no tokens.

### `POST /api/v1/auth/logout`

- Auth required.
- Success `204`. Clears the cookie and deletes the session row.
- Idempotent: already logged out returns `204`.

### `POST /api/v1/auth/forgot-password`

Body: `{ "email": "therapist@example.com" }`.

- Always `202` with `{ "status": "accepted" }`, whether or not the email exists. This avoids account enumeration.
- Cognito errors other than user-not-found are logged and still return `202`, except throttling, which returns `429`.

### `POST /api/v1/auth/forgot-password/confirm`

Body: `{ "email": "…", "code": "123456", "newPassword": "…" }`.

- Success `204`.
- Bad code `400` with `code: "INVALID_RESET_CODE"`.
- Password rejected by the pool policy `422` with `code: "PASSWORD_POLICY"`.

### `GET /api/v1/me`

- Auth required.
- Success `200`: `{ "id", "name", "email" }`.
- No session `401` with `code: "UNAUTHENTICATED"`.

Validation failures on bodies use `422` and `VALIDATION_ERROR`.

## 8. Data model

Uses `User` from phase 2.

New `Session` model:

| Column | Type | Notes |
| --- | --- | --- |
| `id` | UUID | Cookie value |
| `userId` | UUID | FK cascade so a future user removal clears sessions. User removal is still restricted by patient FKs. |
| `refreshTokenEncrypted` | string | Ciphertext, not the raw token |
| `expiresAt` | timestamptz | Indexed |
| `rememberMe` | boolean | |
| `createdAt` | timestamptz | |

A scheduled cleanup can wait until phase 11. Each authenticated request deletes the row if `expiresAt` has passed.

No changes to clinical tables.

## 9. UI behavior

Figma screen 01, desktop, Hebrew RTL. Product name מַאֲרָג.

Elements:

- Email field, label כתובת אימייל
- Password field, label סיסמה, masked
- Remember me, זכור אותי
- Forgot password link, שכחתי סיסמה
- Submit, כניסה למערכת
- A support line, זקוקים לעזרה? פנייה לתמיכה. The support target is a `mailto` from `VITE_SUPPORT_EMAIL` if set, otherwise the line is text without a link. This is display only.

States:

- Submit disabled while the request is in flight, with the button label indicating wait.
- `INVALID_CREDENTIALS`: Hebrew message that the email or password is wrong, fields kept except the password is cleared.
- Network failure: a separate Hebrew message that the service is unavailable.
- Forgot-password page: email, send code, then code and new password. Success returns to login with a short confirmation. The page does not say whether the email exists.

After login, the shell shows the user's name and a logout control, then the empty patient placeholder. Match the Figma sidebar only as far as the name and the נבדקים item. Full chrome is phase 12's pass, but the shell built here should not be thrown away: put it in `AppShell`.

Pixel-perfect colors are not required in this phase. Use a calm layout that can accept the Figma tokens later. Record any token you do extract in `Client/src/styles/tokens.css` as comments if they are still uncertain.

Browser close without remember-me sends logout. Verify it once manually. Do not block the phase if a particular browser drops the keepalive request; the session expiry still bounds the damage.

## 10. Security and privacy

Cognito pool checklist:

- Self-registration off.
- Email as the username attribute.
- Password policy at least 12 characters, mixed case, a number, and a symbol. This is a recommendation; the pool is the enforcement point.
- MFA optional for v1. Do not build a TOTP screen unless the pool requires it. If the pool returns an MFA challenge, return `501` with `code: "MFA_NOT_SUPPORTED"` and document that MFA is deferred. This is a known gap, not a silent success.
- App client: no client-side secret embedded in the frontend. If a secret exists, it stays in `COGNITO_CLIENT_SECRET` on the server.
- Account recovery enabled so forgot-password works.

Server environment, all required for this phase:

| Variable | Secret |
| --- | --- |
| `COGNITO_REGION` | No |
| `COGNITO_USER_POOL_ID` | No |
| `COGNITO_CLIENT_ID` | No |
| `COGNITO_CLIENT_SECRET` | Yes, when the client has a secret |
| `SESSION_ENCRYPTION_KEY` | Yes, 32 bytes, base64 |
| `COOKIE_SECURE` | No |

Never log the password, the refresh token, the cookie value, or the reset code.

Rate-limit login and forgot-password in the application as a backstop: 10 attempts per IP per 15 minutes. Store counters in memory for a single instance in this phase. Phase 11 notes that a second App Runner instance needs a shared counter. Document that limit in the README.

The development user is created by an administrator. Do not seed a password into Prisma or into a committed env file.

## 11. Testing strategy

Unit tests with a fake Cognito provider:

- Valid login upserts the user, sets the cookie, and does not return a token.
- Second login with the same `sub` does not create a second user.
- Invalid login returns `INVALID_CREDENTIALS` and no cookie.
- Logout deletes the session and clears the cookie.
- A request with an expired session receives `SESSION_EXPIRED`.
- `GET /api/v1/me` without a cookie receives `401`.
- `POST` without the CSRF header receives `403`.
- Forgot-password returns `202` for both known and unknown emails when the provider says user-not-found.
- Remember-me true sets a persistent cookie max-age; false does not.

Do not use a real person's email. Use `therapist@example.com`.

Manual check, recorded in the phase notes when implemented: login, reload, logout, wrong password, forgot-password against the development pool if one exists.

## 12. Definition of done

- A user created only in Cognito can log in through the Hebrew form and see `/patients`.
- Reload keeps the session. Logout returns to `/login` and `/patients` redirects.
- Wrong password shows the Hebrew error and does not create a `User` row.
- The database contains no password and no refresh token in clear text. Confirm by reading the `Session` row in a test.
- Public registration is not implemented and is disabled on the pool used for the manual test.
- `GET /api/v1/health` still works without a cookie.
- Every new route other than health and the auth routes listed above returns `401` without a session.
- Lint, typecheck, and the new tests pass.

## 13. Risks and open decisions

- MFA is unsupported in the application. If the clinic requires MFA before any real data, stop before phase 4 and add it. The plan does not include the screens.
- In-memory rate limits do not survive multiple server processes.
- `pagehide` logout is best-effort. Session expiry is the real control.
- Forgot-password reveals nothing about account existence, which means a missing user sees the same confirmation. That is intentional.
- Cookie `Secure` on local HTTP must stay configurable or login will appear to succeed and then vanish.
- No open product decision blocks this phase. Session durations follow the master-plan recommendation.

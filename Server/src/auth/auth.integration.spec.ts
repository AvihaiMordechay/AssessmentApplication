import { INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import request from "supertest";
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { AppModule } from "../app.module";
import { configureApp } from "../configure-app";
import { parseEnv } from "../config/env";
import { PrismaService } from "../prisma/prisma.service";
import {
  AUTH_PROVIDER,
  type AuthProvider,
  type LoginIdentity,
} from "./auth-provider";
import { AuthProviderError } from "./auth.errors";
import { AuthRateLimiter } from "./auth-rate-limiter";
import { CognitoAuthProvider } from "./cognito-auth.provider";

const EMAIL = "therapist@example.com";
const SUB = "auth-test-sub";
const REFRESH = "refresh-token-plaintext-DO-NOT-STORE";
const DAY_MS = 24 * 60 * 60 * 1000;

const authEnvDefaults: Record<string, string> = {
  COGNITO_REGION: "eu-north-1",
  COGNITO_USER_POOL_ID: "eu-north-1_test",
  COGNITO_CLIENT_ID: "test-client-id",
  COGNITO_CLIENT_SECRET: "test-client-secret",
  SESSION_ENCRYPTION_KEY: Buffer.alloc(32, 9).toString("base64"),
  COOKIE_SECURE: "false",
};

const identity: LoginIdentity = {
  sub: SUB,
  email: EMAIL,
  name: "Ada",
  refreshToken: REFRESH,
  expiresInSeconds: 3600,
};

describe("auth routes", () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let limiter: AuthRateLimiter;
  const provider: AuthProvider = {
    login: vi.fn(),
    refresh: vi.fn(),
    forgotPassword: vi.fn(),
    confirmForgotPassword: vi.fn(),
  };

  beforeAll(async () => {
    if (!process.env.DATABASE_URL || !process.env.CLIENT_ORIGIN) {
      throw new Error(
        "DATABASE_URL and CLIENT_ORIGIN are required. Copy Server/.env.example and start PostgreSQL.",
      );
    }

    for (const [name, value] of Object.entries(authEnvDefaults)) {
      if (!process.env[name]) {
        process.env[name] = value;
      }
    }

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(CognitoAuthProvider)
      .useValue(provider)
      .overrideProvider(AUTH_PROVIDER)
      .useValue(provider)
      .compile();

    app = moduleRef.createNestApplication();
    configureApp(app, parseEnv(process.env));
    await app.init();
    prisma = app.get(PrismaService);
    limiter = app.get(AuthRateLimiter);
  });

  beforeEach(() => {
    limiter.reset();
    vi.mocked(provider.login).mockReset();
    vi.mocked(provider.login).mockResolvedValue(identity);
    vi.mocked(provider.refresh).mockReset();
    vi.mocked(provider.forgotPassword).mockReset();
    vi.mocked(provider.forgotPassword).mockResolvedValue(undefined);
    vi.mocked(provider.confirmForgotPassword).mockReset();
    vi.mocked(provider.confirmForgotPassword).mockResolvedValue(undefined);
  });

  afterEach(async () => {
    await removeTherapist(prisma);
  });

  afterAll(async () => {
    await removeTherapist(prisma);
    await app.close();
  });

  it("keeps health public", async () => {
    const response = await request(app.getHttpServer()).get("/api/v1/health");

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ status: "ok", database: "up" });
  });

  it("rejects a mutating request that omits the CSRF header", async () => {
    const response = await request(app.getHttpServer())
      .post("/api/v1/auth/login")
      .send({ email: EMAIL, password: "hunter2" });

    expect(response.status).toBe(403);
    expect(response.body).toMatchObject({ code: "CSRF_HEADER_MISSING" });
    expect(response.headers["set-cookie"]).toBeUndefined();
    expect(provider.login).not.toHaveBeenCalled();
  });

  it("rejects rememberMe and an invalid email before calling Cognito", async () => {
    const response = await request(app.getHttpServer())
      .post("/api/v1/auth/login")
      .set("X-Assessment-Request", "1")
      .send({
        email: "not-an-email",
        password: "hunter2",
        rememberMe: true,
      });

    expect(response.status).toBe(422);
    expect(response.body).toMatchObject({ code: "VALIDATION_ERROR" });
    expect(response.headers["set-cookie"]).toBeUndefined();
    expect(provider.login).not.toHaveBeenCalled();
  });

  it("returns UNAUTHENTICATED for /me without a cookie", async () => {
    const response = await request(app.getHttpServer()).get("/api/v1/me");

    expect(response.status).toBe(401);
    expect(response.body).toMatchObject({ code: "UNAUTHENTICATED" });
  });

  it("upserts the user, sets a 24-hour cookie, and hides the refresh token", async () => {
    const response = await login(app);

    expect(response.status).toBe(200);
    expect(response.body.user).toMatchObject({ name: "Ada", email: EMAIL });
    expect(JSON.stringify(response.body)).not.toContain(REFRESH);
    const header = cookieHeader(response);
    expect(header).toMatch(/Max-Age=86400/i);
    expect(header).toMatch(/HttpOnly/i);

    const session = await prisma.session.findUniqueOrThrow({
      where: { id: sessionId(header) },
    });
    expect(session.expiresAt.getTime() - session.createdAt.getTime()).toBe(
      DAY_MS,
    );
    expect(session).not.toHaveProperty("rememberMe");
    expect(session.refreshTokenEncrypted).not.toContain(REFRESH);
    expect(
      Buffer.from(session.refreshTokenEncrypted, "base64").includes(
        Buffer.from(REFRESH, "utf8"),
      ),
    ).toBe(false);
    expect(await prisma.user.count({ where: { authProviderId: SUB } })).toBe(1);
  });

  it("does not create a second user when the same sub logs in again", async () => {
    await login(app);
    await login(app);

    expect(await prisma.user.count({ where: { authProviderId: SUB } })).toBe(1);
    expect(
      await prisma.session.count({ where: { user: { authProviderId: SUB } } }),
    ).toBe(2);
  });

  it("returns INVALID_CREDENTIALS and sets no cookie", async () => {
    const usersBefore = await prisma.user.count({ where: { email: EMAIL } });
    vi.mocked(provider.login).mockRejectedValue(
      new AuthProviderError("invalid_credentials"),
    );

    const response = await login(app, "wrong-password");

    expect(response.status).toBe(401);
    expect(response.body).toMatchObject({ code: "INVALID_CREDENTIALS" });
    expect(response.headers["set-cookie"]).toBeUndefined();
    expect(await prisma.user.count({ where: { email: EMAIL } })).toBe(
      usersBefore,
    );
  });

  it("deletes the session on logout and stays successful when repeated", async () => {
    const loggedIn = await login(app);
    const id = sessionId(cookieHeader(loggedIn));

    const response = await request(app.getHttpServer())
      .post("/api/v1/auth/logout")
      .set("X-Assessment-Request", "1")
      .set("Cookie", `assessment_session=${id}`);

    expect(response.status).toBe(204);
    expect(cookieHeader(response)).toContain("assessment_session=");
    expect(await prisma.session.findUnique({ where: { id } })).toBeNull();

    const again = await request(app.getHttpServer())
      .post("/api/v1/auth/logout")
      .set("X-Assessment-Request", "1");
    expect(again.status).toBe(204);
  });

  it("returns SESSION_EXPIRED and clears the cookie when expiresAt has passed", async () => {
    const loggedIn = await login(app);
    const id = sessionId(cookieHeader(loggedIn));
    await prisma.session.update({
      where: { id },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });

    const response = await request(app.getHttpServer())
      .get("/api/v1/me")
      .set("Cookie", `assessment_session=${id}`);

    expect(response.status).toBe(401);
    expect(response.body).toMatchObject({ code: "SESSION_EXPIRED" });
    expect(cookieHeader(response)).toContain("assessment_session=");
    expect(await prisma.session.findUnique({ where: { id } })).toBeNull();
  });

  it("accepts forgot-password for a known email and for an unknown email", async () => {
    const known = await request(app.getHttpServer())
      .post("/api/v1/auth/forgot-password")
      .set("X-Assessment-Request", "1")
      .send({ email: EMAIL });

    expect(known.status).toBe(202);
    expect(known.body).toEqual({ status: "accepted" });

    vi.mocked(provider.forgotPassword).mockRejectedValueOnce(
      new AuthProviderError("invalid_credentials"),
    );
    const unknown = await request(app.getHttpServer())
      .post("/api/v1/auth/forgot-password")
      .set("X-Assessment-Request", "1")
      .send({ email: "missing@example.com" });

    expect(unknown.status).toBe(202);
    expect(unknown.body).toEqual({ status: "accepted" });
  });

  it("returns PASSWORD_POLICY without a local complexity check", async () => {
    vi.mocked(provider.confirmForgotPassword).mockRejectedValue(
      new AuthProviderError("password_policy"),
    );

    const response = await request(app.getHttpServer())
      .post("/api/v1/auth/forgot-password/confirm")
      .set("X-Assessment-Request", "1")
      .send({ email: EMAIL, code: "123456", newPassword: "short" });

    expect(response.status).toBe(422);
    expect(response.body).toMatchObject({ code: "PASSWORD_POLICY" });
    expect(provider.confirmForgotPassword).toHaveBeenCalledWith(
      EMAIL,
      "123456",
      "short",
    );
  });
});

async function login(
  app: INestApplication,
  password = "secret",
): Promise<request.Response> {
  return request(app.getHttpServer())
    .post("/api/v1/auth/login")
    .set("X-Assessment-Request", "1")
    .send({ email: EMAIL, password });
}

function cookieHeader(response: request.Response): string {
  const raw = response.headers["set-cookie"];
  if (!raw) return "";
  return Array.isArray(raw) ? raw.join("; ") : raw;
}

function sessionId(header: string): string {
  const match = /assessment_session=([^;]+)/.exec(header);
  const value = match?.[1];
  if (!value) throw new Error("missing session cookie");
  return decodeURIComponent(value);
}

async function removeTherapist(prisma: PrismaService): Promise<void> {
  const users = await prisma.user.findMany({
    where: { OR: [{ email: EMAIL }, { authProviderId: SUB }] },
    select: { id: true },
  });
  const ids = users.map((user) => user.id);
  if (ids.length === 0) return;
  const ownedPatients = await prisma.patient.count({
    where: {
      OR: [
        { createdById: { in: ids } },
        { updatedById: { in: ids } },
        { lockedByUserId: { in: ids } },
      ],
    },
  });
  if (ownedPatients > 0) return;
  await prisma.session.deleteMany({ where: { userId: { in: ids } } });
  await prisma.user.deleteMany({ where: { id: { in: ids } } });
}

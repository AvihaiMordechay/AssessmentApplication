import { Logger } from "@nestjs/common";
import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Env } from "../config/env";
import type { PrismaService } from "../prisma/prisma.service";
import type { AuthProvider, LoginIdentity } from "./auth-provider";
import { AuthProviderError } from "./auth.errors";
import { decryptRefreshToken } from "./session-encryption";
import { SessionService } from "./session.service";

const key = Buffer.alloc(32, 4).toString("base64");
const env: Env = {
  DATABASE_URL: "postgresql://assessment:assessment@localhost:5433/assessment",
  CLIENT_ORIGIN: "http://localhost:5173",
  PORT: 3000,
  NODE_ENV: "test",
  COGNITO_REGION: "eu-north-1",
  COGNITO_USER_POOL_ID: "eu-north-1_test",
  COGNITO_CLIENT_ID: "test-client-id",
  COGNITO_CLIENT_SECRET: "test-client-secret",
  SESSION_ENCRYPTION_KEY: key,
  COOKIE_SECURE: false,
};

const ORIGIN = new Date("2026-01-01T00:00:00.000Z");

describe("SessionService", () => {
  const warn = vi.spyOn(Logger.prototype, "warn").mockImplementation(() => {});
  const error = vi
    .spyOn(Logger.prototype, "error")
    .mockImplementation(() => {});

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(ORIGIN);
    warn.mockClear();
    error.mockClear();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("upserts the user and stores ciphertext that hides the refresh token", async () => {
    const memory = memoryPrisma();
    const provider = fakeProvider();
    const service = new SessionService(
      memory.client as unknown as PrismaService,
      provider as unknown as AuthProvider,
      env,
    );
    const refreshToken = "refresh-token-plaintext-DO-NOT-STORE";

    const established = await service.start(
      identity({ refreshToken, name: "Ada" }),
    );

    expect(established.user).toEqual({
      id: memory.users[0]?.id,
      name: "Ada",
      email: "therapist@example.com",
    });
    expect(memory.users).toHaveLength(1);
    const session = memory.sessions[0];
    expect(session?.id).toBe(established.sessionId);
    expect(session?.expiresAt.getTime() - session!.createdAt.getTime()).toBe(
      24 * 60 * 60 * 1000,
    );
    expect(session?.accessTokenExpiresAt.toISOString()).toBe(
      "2026-01-01T01:00:00.000Z",
    );
    expect(session?.refreshTokenEncrypted).not.toContain(refreshToken);
    expect(
      Buffer.from(session!.refreshTokenEncrypted, "base64").includes(
        Buffer.from(refreshToken, "utf8"),
      ),
    ).toBe(false);
    expect(decryptRefreshToken(session!.refreshTokenEncrypted, key)).toBe(
      refreshToken,
    );
    expect(JSON.stringify(established)).not.toContain(refreshToken);
    expect(logged()).not.toContain(refreshToken);
  });

  it("updates the same user on a later login and fills a missing name", async () => {
    const memory = memoryPrisma();
    const service = new SessionService(
      memory.client as unknown as PrismaService,
      fakeProvider() as unknown as AuthProvider,
      env,
    );

    await service.start(identity({ name: "Ada", sub: "sub-1" }));
    const second = await service.start(
      identity({
        name: null,
        sub: "sub-1",
        email: "renamed@example.com",
        refreshToken: "second-refresh-token",
      }),
    );

    expect(memory.users).toHaveLength(1);
    expect(memory.users[0]).toMatchObject({
      authProviderId: "sub-1",
      name: "renamed",
      email: "renamed@example.com",
    });
    expect(second.user.name).toBe("renamed");
    expect(memory.sessions).toHaveLength(2);
  });

  it("treats a missing or malformed cookie as anonymous", async () => {
    const memory = memoryPrisma();
    const service = new SessionService(
      memory.client as unknown as PrismaService,
      fakeProvider() as unknown as AuthProvider,
      env,
    );

    await expect(service.resolve(undefined)).resolves.toEqual({
      status: "anonymous",
    });
    await expect(service.resolve("not-a-uuid")).resolves.toEqual({
      status: "anonymous",
    });
    expect(memory.client.session.findUnique).not.toHaveBeenCalled();
  });

  it("deletes an expired session and reports SESSION_EXPIRED", async () => {
    const memory = memoryPrisma();
    const service = new SessionService(
      memory.client as unknown as PrismaService,
      fakeProvider() as unknown as AuthProvider,
      env,
    );
    const established = await service.start(identity({}));
    vi.setSystemTime(new Date(ORIGIN.getTime() + 24 * 60 * 60 * 1000));

    await expect(service.resolve(established.sessionId)).resolves.toEqual({
      status: "expired",
    });
    expect(memory.sessions).toHaveLength(0);
  });

  it("refreshes inside the five-minute window and stores a rotated token", async () => {
    const memory = memoryPrisma();
    const provider = fakeProvider();
    provider.refresh.mockResolvedValue({
      refreshToken: "rotated-refresh-token",
      expiresInSeconds: 3600,
    });
    const service = new SessionService(
      memory.client as unknown as PrismaService,
      provider as unknown as AuthProvider,
      env,
    );
    const established = await service.start(
      identity({ refreshToken: "original-refresh-token" }),
    );

    vi.setSystemTime(new Date(ORIGIN.getTime() + 55 * 60 * 1000));
    await expect(service.resolve(established.sessionId)).resolves.toMatchObject(
      {
        status: "ok",
        user: { email: "therapist@example.com" },
      },
    );

    expect(provider.refresh).toHaveBeenCalledWith(
      "therapist@example.com",
      "original-refresh-token",
    );
    const session = memory.sessions[0];
    expect(session?.accessTokenExpiresAt.toISOString()).toBe(
      "2026-01-01T01:55:00.000Z",
    );
    expect(session?.refreshTokenEncrypted).not.toContain(
      "rotated-refresh-token",
    );
    expect(decryptRefreshToken(session!.refreshTokenEncrypted, key)).toBe(
      "rotated-refresh-token",
    );
    expect(logged()).not.toContain("original-refresh-token");
    expect(logged()).not.toContain("rotated-refresh-token");
  });

  it("does not refresh when the access token is outside the window", async () => {
    const memory = memoryPrisma();
    const provider = fakeProvider();
    const service = new SessionService(
      memory.client as unknown as PrismaService,
      provider as unknown as AuthProvider,
      env,
    );
    const established = await service.start(identity({}));

    vi.setSystemTime(new Date(ORIGIN.getTime() + 55 * 60 * 1000 - 1));
    await expect(service.resolve(established.sessionId)).resolves.toMatchObject(
      {
        status: "ok",
      },
    );
    expect(provider.refresh).not.toHaveBeenCalled();
  });

  it("deletes the session when refresh fails", async () => {
    const memory = memoryPrisma();
    const provider = fakeProvider();
    provider.refresh.mockRejectedValue(
      new AuthProviderError("invalid_credentials"),
    );
    const service = new SessionService(
      memory.client as unknown as PrismaService,
      provider as unknown as AuthProvider,
      env,
    );
    const established = await service.start(
      identity({ refreshToken: "original-refresh-token" }),
    );
    vi.setSystemTime(new Date(ORIGIN.getTime() + 55 * 60 * 1000));

    await expect(service.resolve(established.sessionId)).resolves.toEqual({
      status: "expired",
    });
    expect(memory.sessions).toHaveLength(0);
    expect(logged()).not.toContain("original-refresh-token");
  });

  it("treats a missing session on logout as success", async () => {
    const memory = memoryPrisma();
    const service = new SessionService(
      memory.client as unknown as PrismaService,
      fakeProvider() as unknown as AuthProvider,
      env,
    );
    const established = await service.start(identity({}));

    await service.revoke(established.sessionId);
    await service.revoke(established.sessionId);
    await service.revoke(undefined);

    expect(memory.sessions).toHaveLength(0);
  });
});

function identity(overrides: Partial<LoginIdentity>): LoginIdentity {
  return {
    sub: "sub-1",
    email: "therapist@example.com",
    name: "Ada",
    refreshToken: "refresh-token-plaintext-DO-NOT-STORE",
    expiresInSeconds: 3600,
    ...overrides,
  };
}

function fakeProvider() {
  return {
    login: vi.fn(),
    refresh: vi.fn(),
    forgotPassword: vi.fn(),
    confirmForgotPassword: vi.fn(),
  };
}

function logged(): string {
  const warnings = vi.mocked(Logger.prototype.warn).mock.calls;
  const errors = vi.mocked(Logger.prototype.error).mock.calls;
  return [...warnings, ...errors]
    .flat()
    .map((part) => String(part))
    .join(" ");
}

interface UserRow {
  id: string;
  authProviderId: string;
  name: string;
  email: string;
}

interface SessionRow {
  id: string;
  userId: string;
  refreshTokenEncrypted: string;
  accessTokenExpiresAt: Date;
  expiresAt: Date;
  createdAt: Date;
}

function memoryPrisma(): {
  users: UserRow[];
  sessions: SessionRow[];
  client: {
    user: { upsert: ReturnType<typeof vi.fn> };
    session: {
      create: ReturnType<typeof vi.fn>;
      findUnique: ReturnType<typeof vi.fn>;
      update: ReturnType<typeof vi.fn>;
      deleteMany: ReturnType<typeof vi.fn>;
    };
  };
} {
  const users: UserRow[] = [];
  const sessions: SessionRow[] = [];
  const client = {
    user: {
      upsert: vi.fn(
        async (args: {
          where: { authProviderId: string };
          create: { authProviderId: string; name: string; email: string };
          update: { name: string; email: string };
        }) => {
          const existing = users.find(
            (user) => user.authProviderId === args.where.authProviderId,
          );
          if (existing) {
            existing.name = args.update.name;
            existing.email = args.update.email;
            return existing;
          }
          const created: UserRow = {
            id: randomUUID(),
            authProviderId: args.create.authProviderId,
            name: args.create.name,
            email: args.create.email,
          };
          users.push(created);
          return created;
        },
      ),
    },
    session: {
      create: vi.fn(
        async (args: {
          data: {
            userId: string;
            refreshTokenEncrypted: string;
            accessTokenExpiresAt: Date;
            expiresAt: Date;
            createdAt: Date;
          };
        }) => {
          const created: SessionRow = {
            id: randomUUID(),
            userId: args.data.userId,
            refreshTokenEncrypted: args.data.refreshTokenEncrypted,
            accessTokenExpiresAt: args.data.accessTokenExpiresAt,
            expiresAt: args.data.expiresAt,
            createdAt: args.data.createdAt,
          };
          sessions.push(created);
          return created;
        },
      ),
      findUnique: vi.fn(async (args: { where: { id: string } }) => {
        const row = sessions.find((session) => session.id === args.where.id);
        if (!row) return null;
        const user = users.find((item) => item.id === row.userId) ?? null;
        return { ...row, user };
      }),
      update: vi.fn(
        async (args: {
          where: { id: string };
          data: Partial<
            Pick<SessionRow, "refreshTokenEncrypted" | "accessTokenExpiresAt">
          >;
        }) => {
          const row = sessions.find((session) => session.id === args.where.id);
          if (!row) throw new Error("missing session");
          Object.assign(row, args.data);
          return row;
        },
      ),
      deleteMany: vi.fn(async (args: { where: { id: string } }) => {
        const before = sessions.length;
        for (let index = sessions.length - 1; index >= 0; index -= 1) {
          if (sessions[index]?.id === args.where.id) sessions.splice(index, 1);
        }
        return { count: before - sessions.length };
      }),
    },
  };
  return { users, sessions, client };
}

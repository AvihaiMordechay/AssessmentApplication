import { Inject, Injectable, Logger } from "@nestjs/common";
import type { User } from "@assessment/shared";
import { APP_ENV } from "../config/app-env";
import type { Env } from "../config/env";
import { PrismaService } from "../prisma/prisma.service";
import {
  AUTH_PROVIDER,
  type AuthProvider,
  type LoginIdentity,
  type RefreshedTokens,
} from "./auth-provider";
import { AuthProviderError } from "./auth.errors";
import { decryptRefreshToken, encryptRefreshToken } from "./session-encryption";
import {
  ACCESS_TOKEN_REFRESH_WINDOW_MS,
  SESSION_TTL_MS,
} from "./session.constants";

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function displayName(name: string | null, email: string): string {
  const trimmed = name?.trim() ?? "";
  if (trimmed.length > 0) return trimmed;
  const localPart = email.split("@")[0]?.trim() ?? "";
  return localPart.length > 0 ? localPart : email;
}

export type ResolvedSession =
  | { status: "ok"; user: User }
  | { status: "anonymous" }
  | { status: "expired" };

interface StoredSession {
  id: string;
  refreshTokenEncrypted: string;
  accessTokenExpiresAt: Date;
  expiresAt: Date;
  user: { id: string; name: string; email: string };
}

class SessionRefreshError extends Error {
  constructor() {
    super("Session refresh failed.");
    this.name = "SessionRefreshError";
  }
}

@Injectable()
export class SessionService {
  private readonly logger = new Logger(SessionService.name);
  private readonly refreshLocks = new Map<string, Promise<void>>();

  constructor(
    private readonly prisma: PrismaService,
    @Inject(AUTH_PROVIDER) private readonly authProvider: AuthProvider,
    @Inject(APP_ENV) private readonly env: Env,
  ) {}

  async start(
    identity: LoginIdentity,
  ): Promise<{ sessionId: string; user: User }> {
    try {
      const name = displayName(identity.name, identity.email);
      const user = await this.prisma.user.upsert({
        where: { authProviderId: identity.sub },
        create: {
          authProviderId: identity.sub,
          name,
          email: identity.email,
        },
        update: { name, email: identity.email },
      });
      const now = new Date();
      const session = await this.prisma.session.create({
        data: {
          userId: user.id,
          refreshTokenEncrypted: encryptRefreshToken(
            identity.refreshToken,
            this.env.SESSION_ENCRYPTION_KEY,
          ),
          accessTokenExpiresAt: new Date(
            now.getTime() + identity.expiresInSeconds * 1000,
          ),
          expiresAt: new Date(now.getTime() + SESSION_TTL_MS),
          createdAt: now,
        },
      });
      return {
        sessionId: session.id,
        user: { id: user.id, name: user.name, email: user.email },
      };
    } catch (error) {
      this.logSafe(error);
      throw new Error("Could not store the session.", { cause: error });
    }
  }

  async resolve(sessionId: string | undefined): Promise<ResolvedSession> {
    if (!sessionId || !UUID_PATTERN.test(sessionId)) {
      return { status: "anonymous" };
    }

    const session = await this.prisma.session.findUnique({
      where: { id: sessionId },
      include: { user: true },
    });
    if (!session?.user) return { status: "anonymous" };

    if (session.expiresAt.getTime() <= Date.now()) {
      await this.prisma.session.deleteMany({ where: { id: session.id } });
      return { status: "expired" };
    }

    const stored: StoredSession = {
      id: session.id,
      refreshTokenEncrypted: session.refreshTokenEncrypted,
      accessTokenExpiresAt: session.accessTokenExpiresAt,
      expiresAt: session.expiresAt,
      user: {
        id: session.user.id,
        name: session.user.name,
        email: session.user.email,
      },
    };

    try {
      await this.refreshIfNeeded(stored);
    } catch (error) {
      if (!(error instanceof SessionRefreshError)) throw error;
      try {
        await this.prisma.session.deleteMany({ where: { id: session.id } });
      } catch (deleteError) {
        this.logSafe(deleteError);
        throw deleteError;
      }
      return { status: "expired" };
    }

    return { status: "ok", user: stored.user };
  }

  async revoke(sessionId: string | undefined): Promise<void> {
    if (!sessionId || !UUID_PATTERN.test(sessionId)) return;
    await this.prisma.session.deleteMany({ where: { id: sessionId } });
  }

  private async refreshIfNeeded(session: StoredSession): Promise<void> {
    // The access token is not stored. Refresh inside the five-minute window.
    if (
      session.accessTokenExpiresAt.getTime() - Date.now() >
      ACCESS_TOKEN_REFRESH_WINDOW_MS
    ) {
      return;
    }

    const existing = this.refreshLocks.get(session.id);
    if (existing) {
      await existing;
      return;
    }

    const pending = this.performRefresh(session).finally(() => {
      this.refreshLocks.delete(session.id);
    });
    this.refreshLocks.set(session.id, pending);
    await pending;
  }

  private async performRefresh(session: StoredSession): Promise<void> {
    let refreshToken: string;
    try {
      refreshToken = decryptRefreshToken(
        session.refreshTokenEncrypted,
        this.env.SESSION_ENCRYPTION_KEY,
      );
    } catch {
      this.logger.warn("Session refresh token could not be read.");
      throw new SessionRefreshError();
    }

    let refreshed: RefreshedTokens;
    try {
      refreshed = await this.authProvider.refresh(
        session.user.email,
        refreshToken,
      );
    } catch (error) {
      if (!(error instanceof AuthProviderError)) this.logSafe(error);
      throw new SessionRefreshError();
    }

    const accessTokenExpiresAt = new Date(
      Date.now() + refreshed.expiresInSeconds * 1000,
    );
    try {
      await this.prisma.session.update({
        where: { id: session.id },
        data: refreshed.refreshToken
          ? {
              accessTokenExpiresAt,
              refreshTokenEncrypted: encryptRefreshToken(
                refreshed.refreshToken,
                this.env.SESSION_ENCRYPTION_KEY,
              ),
            }
          : { accessTokenExpiresAt },
      });
    } catch (error) {
      this.logSafe(error);
      throw new SessionRefreshError();
    }
  }

  private logSafe(error: unknown): void {
    if (!(error instanceof Error)) {
      this.logger.error("Session storage failed.");
      return;
    }
    this.logger.error(
      error.message
        .replace(/postgres(?:ql)?:\/\/\S+/gi, "[redacted]")
        .replace(/[^\s@]+@[^\s@]+/g, "[redacted]"),
    );
  }
}

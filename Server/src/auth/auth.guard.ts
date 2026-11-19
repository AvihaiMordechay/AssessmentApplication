import {
  type CanActivate,
  type ExecutionContext,
  HttpStatus,
  Inject,
  Injectable,
} from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import type { Request, Response } from "express";
import { APP_ENV } from "../config/app-env";
import type { Env } from "../config/env";
import { apiException } from "./auth.errors";
import { IS_PUBLIC_KEY } from "./public.decorator";
import { attachUser } from "./request-user";
import { clearSessionCookie, readSessionCookie } from "./session-cookie";
import { SessionService } from "./session.service";

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly sessions: SessionService,
    @Inject(APP_ENV) private readonly env: Env,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const request = context.switchToHttp().getRequest<Request>();
    const resolved = await this.sessions.resolve(readSessionCookie(request));
    if (resolved.status === "ok") {
      attachUser(request, resolved.user);
      return true;
    }
    if (resolved.status === "expired") {
      const response = context.switchToHttp().getResponse<Response>();
      clearSessionCookie(response, this.env.COOKIE_SECURE);
      throw apiException(
        HttpStatus.UNAUTHORIZED,
        "SESSION_EXPIRED",
        "Session has expired.",
      );
    }
    throw apiException(
      HttpStatus.UNAUTHORIZED,
      "UNAUTHENTICATED",
      "Authentication is required.",
    );
  }
}

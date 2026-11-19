import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
  Logger,
  Post,
  Req,
  Res,
} from "@nestjs/common";
import type {
  ForgotPasswordAccepted,
  LoginResponse,
  User,
} from "@assessment/shared";
import type { Request, Response } from "express";
import { APP_ENV } from "../config/app-env";
import type { Env } from "../config/env";
import { AUTH_PROVIDER, type AuthProvider } from "./auth-provider";
import { AuthProviderError, throwAuthFailure } from "./auth.errors";
import { AuthRateLimiter, clientAddress } from "./auth-rate-limiter";
import {
  ConfirmForgotPasswordBody,
  ForgotPasswordBody,
  LoginBody,
} from "./auth.dto";
import { Public } from "./public.decorator";
import { currentUser } from "./request-user";
import {
  clearSessionCookie,
  readSessionCookie,
  setSessionCookie,
} from "./session-cookie";
import { SessionService } from "./session.service";

@Controller("auth")
export class AuthController {
  private readonly logger = new Logger(AuthController.name);

  constructor(
    @Inject(APP_ENV) private readonly env: Env,
    @Inject(AUTH_PROVIDER) private readonly authProvider: AuthProvider,
    private readonly sessions: SessionService,
    private readonly rateLimiter: AuthRateLimiter,
  ) {}

  @Public()
  @HttpCode(HttpStatus.OK)
  @Post("login")
  async login(
    @Body() body: LoginBody,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<LoginResponse> {
    this.rateLimiter.consume(clientAddress(request));
    try {
      const identity = await this.authProvider.login(body.email, body.password);
      const established = await this.sessions.start(identity);
      setSessionCookie(response, established.sessionId, this.env.COOKIE_SECURE);
      return { user: established.user };
    } catch (error) {
      if (error instanceof AuthProviderError) throwAuthFailure(error.failure);
      throw error;
    }
  }

  @Public()
  @HttpCode(HttpStatus.NO_CONTENT)
  @Post("logout")
  async logout(
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<void> {
    await this.sessions.revoke(readSessionCookie(request));
    clearSessionCookie(response, this.env.COOKIE_SECURE);
  }

  @Public()
  @HttpCode(HttpStatus.ACCEPTED)
  @Post("forgot-password")
  async forgotPassword(
    @Body() body: ForgotPasswordBody,
    @Req() request: Request,
  ): Promise<ForgotPasswordAccepted> {
    this.rateLimiter.consume(clientAddress(request));
    try {
      await this.authProvider.forgotPassword(body.email);
    } catch (error) {
      if (error instanceof AuthProviderError && error.failure === "throttled") {
        throwAuthFailure(error.failure);
      }
      if (!(error instanceof AuthProviderError)) {
        this.logger.warn("Authentication provider failed.");
      }
    }
    return { status: "accepted" };
  }

  @Public()
  @HttpCode(HttpStatus.NO_CONTENT)
  @Post("forgot-password/confirm")
  async confirmForgotPassword(
    @Body() body: ConfirmForgotPasswordBody,
    @Req() request: Request,
  ): Promise<void> {
    this.rateLimiter.consume(clientAddress(request));
    try {
      await this.authProvider.confirmForgotPassword(
        body.email,
        body.code,
        body.newPassword,
      );
    } catch (error) {
      if (error instanceof AuthProviderError) {
        throwAuthFailure(
          error.failure === "invalid_credentials"
            ? "invalid_reset_code"
            : error.failure,
        );
      }
      throw error;
    }
  }
}

@Controller("me")
export class MeController {
  @Get()
  me(@Req() request: Request): User {
    return currentUser(request);
  }
}

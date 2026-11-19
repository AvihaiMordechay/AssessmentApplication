import { Module } from "@nestjs/common";
import { APP_GUARD } from "@nestjs/core";
import { APP_ENV } from "../config/app-env";
import { parseEnv, type Env } from "../config/env";
import { PrismaModule } from "../prisma/prisma.module";
import { AUTH_PROVIDER } from "./auth-provider";
import { AuthController, MeController } from "./auth.controller";
import { AuthGuard } from "./auth.guard";
import { AuthRateLimiter } from "./auth-rate-limiter";
import { CognitoAuthProvider } from "./cognito-auth.provider";
import { CsrfGuard } from "./csrf.guard";
import { SessionService } from "./session.service";

@Module({
  imports: [PrismaModule],
  controllers: [AuthController, MeController],
  providers: [
    {
      provide: APP_ENV,
      useFactory: (): Env => parseEnv(process.env),
    },
    // Login and both forgot-password routes share this process-local limiter.
    AuthRateLimiter,
    SessionService,
    {
      provide: CognitoAuthProvider,
      useFactory: (env: Env) => new CognitoAuthProvider(env),
      inject: [APP_ENV],
    },
    {
      provide: AUTH_PROVIDER,
      useExisting: CognitoAuthProvider,
    },
    {
      provide: APP_GUARD,
      useClass: CsrfGuard,
    },
    {
      provide: APP_GUARD,
      useClass: AuthGuard,
    },
  ],
  exports: [AuthRateLimiter, SessionService, AUTH_PROVIDER],
})
export class AuthModule {}

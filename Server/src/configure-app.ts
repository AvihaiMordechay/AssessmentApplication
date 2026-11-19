import {
  type INestApplication,
  ValidationPipe,
  VersioningType,
} from "@nestjs/common";
import cookieParser from "cookie-parser";
import type { Env } from "./config/env";
import { ApiExceptionFilter } from "./common/api-exception.filter";
import { validationExceptionFactory } from "./common/validation-exception";

export function configureApp(app: INestApplication, env: Env): void {
  app.use(cookieParser());
  app.setGlobalPrefix("api");
  app.enableVersioning({
    type: VersioningType.URI,
    defaultVersion: "1",
  });
  app.enableCors({
    origin: env.CLIENT_ORIGIN,
    credentials: true,
  });
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      transform: true,
      forbidNonWhitelisted: true,
      exceptionFactory: validationExceptionFactory,
    }),
  );
  app.useGlobalFilters(new ApiExceptionFilter());
}

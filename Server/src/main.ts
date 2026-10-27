import "reflect-metadata";
import { resolve } from "node:path";
import { Logger } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { config as loadEnv } from "dotenv";
import { AppModule } from "./app.module";
import { configureApp } from "./configure-app";
import { parseEnv } from "./config/env";

loadEnv({ path: resolve(__dirname, "../.env") });

async function bootstrap(): Promise<void> {
  const env = parseEnv(process.env);
  const logger = new Logger("Bootstrap");
  logger.log("Database configuration is present.");

  const app = await NestFactory.create(AppModule);
  configureApp(app, env);
  app.enableShutdownHooks();
  await app.listen(env.PORT);
  logger.log(`API listening on port ${env.PORT}`);
}

bootstrap().catch((error: unknown) => {
  const message =
    error instanceof Error
      ? error.message.replace(/postgres(?:ql)?:\/\/\S+/gi, "[redacted]")
      : "Server failed to start.";
  console.error(message);
  process.exit(1);
});

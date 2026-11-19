import { INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { AppModule } from "../app.module";
import { configureApp } from "../configure-app";
import { parseEnv } from "../config/env";

const authEnvDefaults: Record<string, string> = {
  COGNITO_REGION: "eu-north-1",
  COGNITO_USER_POOL_ID: "eu-north-1_test",
  COGNITO_CLIENT_ID: "test-client-id",
  COGNITO_CLIENT_SECRET: "test-client-secret",
  SESSION_ENCRYPTION_KEY: Buffer.alloc(32, 9).toString("base64"),
  COOKIE_SECURE: "false",
};

describe("GET /api/v1/health", () => {
  let app: INestApplication;

  beforeAll(async () => {
    if (!process.env.DATABASE_URL || !process.env.CLIENT_ORIGIN) {
      throw new Error(
        "DATABASE_URL and CLIENT_ORIGIN are required. Copy Server/.env.example and start PostgreSQL.",
      );
    }

    // Health does not call Cognito. Fill only the blanks so parseEnv can
    // boot when Server/.env has no pool yet. Values already set stay.
    for (const [name, value] of Object.entries(authEnvDefaults)) {
      if (!process.env[name]) {
        process.env[name] = value;
      }
    }

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication();
    configureApp(app, parseEnv(process.env));
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it("returns 200 when PostgreSQL is reachable", async () => {
    const response = await request(app.getHttpServer()).get("/api/v1/health");

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ status: "ok", database: "up" });
  });
});

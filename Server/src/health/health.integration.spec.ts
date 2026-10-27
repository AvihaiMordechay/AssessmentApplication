import { INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { AppModule } from "../app.module";
import { configureApp } from "../configure-app";
import { parseEnv } from "../config/env";

describe("GET /api/v1/health", () => {
  let app: INestApplication;

  beforeAll(async () => {
    if (!process.env.DATABASE_URL || !process.env.CLIENT_ORIGIN) {
      throw new Error(
        "DATABASE_URL and CLIENT_ORIGIN are required. Copy Server/.env.example and start PostgreSQL.",
      );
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

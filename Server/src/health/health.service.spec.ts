import { HttpException } from "@nestjs/common";
import type { HealthResponse } from "@assessment/shared";
import { describe, expect, it, vi } from "vitest";
import { HealthService } from "./health.service";
import type { PrismaService } from "../prisma/prisma.service";

describe("HealthService", () => {
  it("returns ok when the database answers", async () => {
    const prisma = {
      $queryRaw: vi.fn().mockResolvedValue([{ "?column?": 1 }]),
    };
    const service = new HealthService(prisma as unknown as PrismaService);

    await expect(service.check()).resolves.toEqual({
      status: "ok",
      database: "up",
    } satisfies HealthResponse);
  });

  it("returns the unavailable envelope when the query fails", async () => {
    const prisma = {
      $queryRaw: vi.fn().mockRejectedValue(new Error("connect ECONNREFUSED")),
    };
    const service = new HealthService(prisma as unknown as PrismaService);

    await expect(service.check()).rejects.toBeInstanceOf(HttpException);
    try {
      await service.check();
    } catch (error) {
      expect(error).toBeInstanceOf(HttpException);
      const exception = error as HttpException;
      expect(exception.getStatus()).toBe(503);
      expect(exception.getResponse()).toEqual({
        code: "DATABASE_UNAVAILABLE",
        message: "Database is unavailable.",
        details: {},
      });
      expect(JSON.stringify(exception.getResponse())).not.toContain(
        "ECONNREFUSED",
      );
    }
  });
});

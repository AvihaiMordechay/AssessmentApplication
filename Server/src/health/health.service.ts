import { HttpException, HttpStatus, Injectable, Logger } from "@nestjs/common";
import type { HealthResponse } from "@assessment/shared";
import { PrismaService } from "../prisma/prisma.service";

@Injectable()
export class HealthService {
  private readonly logger = new Logger(HealthService.name);

  constructor(private readonly prisma: PrismaService) {}

  async check(): Promise<HealthResponse> {
    try {
      await this.prisma.$queryRaw`SELECT 1`;
    } catch {
      this.logger.error("Database health check failed.");
      throw new HttpException(
        {
          code: "DATABASE_UNAVAILABLE",
          message: "Database is unavailable.",
          details: {},
        },
        HttpStatus.SERVICE_UNAVAILABLE,
      );
    }

    return { status: "ok", database: "up" };
  }
}

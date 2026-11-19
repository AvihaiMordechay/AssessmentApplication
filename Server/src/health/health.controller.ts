import { Controller, Get } from "@nestjs/common";
import type { HealthResponse } from "@assessment/shared";
import { Public } from "../auth/public.decorator";
import { HealthService } from "./health.service";

@Public()
@Controller("health")
export class HealthController {
  constructor(private readonly healthService: HealthService) {}

  @Get()
  check(): Promise<HealthResponse> {
    return this.healthService.check();
  }
}

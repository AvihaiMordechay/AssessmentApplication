import {
  type CanActivate,
  type ExecutionContext,
  HttpStatus,
  Injectable,
} from "@nestjs/common";
import type { Request } from "express";
import { apiException } from "./auth.errors";

const MUTATING_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

@Injectable()
export class CsrfGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<Request>();
    if (!MUTATING_METHODS.has(request.method.toUpperCase())) return true;
    if (csrfHeader(request) === "1") return true;
    throw apiException(
      HttpStatus.FORBIDDEN,
      "CSRF_HEADER_MISSING",
      "Request header is missing.",
    );
  }
}

function csrfHeader(request: Request): string | undefined {
  const raw = request.headers["x-assessment-request"];
  return typeof raw === "string" ? raw : undefined;
}

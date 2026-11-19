import { HttpStatus, Injectable } from "@nestjs/common";
import type { Request } from "express";
import { apiException } from "./auth.errors";

export const AUTH_ATTEMPT_LIMIT = 10;
export const AUTH_ATTEMPT_WINDOW_MS = 15 * 60 * 1000;

// Counters live in this process only. Another server process does not see them.
@Injectable()
export class AuthRateLimiter {
  private readonly hits = new Map<string, number[]>();

  consume(key: string, now = Date.now()): void {
    this.sweep(now);
    const recent = this.hits.get(key) ?? [];
    if (recent.length >= AUTH_ATTEMPT_LIMIT) {
      throw apiException(
        HttpStatus.TOO_MANY_REQUESTS,
        "AUTH_RATE_LIMITED",
        "Too many attempts. Try again later.",
      );
    }
    recent.push(now);
    this.hits.set(key, recent);
  }

  reset(): void {
    this.hits.clear();
  }

  private sweep(now: number): void {
    for (const [key, stamps] of this.hits) {
      const recent = stamps.filter(
        (stamp) => now - stamp < AUTH_ATTEMPT_WINDOW_MS,
      );
      if (recent.length === 0) this.hits.delete(key);
      else if (recent.length !== stamps.length) this.hits.set(key, recent);
    }
  }
}

export function clientAddress(request: Request): string {
  const ip = request.ip;
  if (typeof ip === "string" && ip.trim().length > 0) return ip.trim();
  const remote = request.socket?.remoteAddress;
  if (typeof remote === "string" && remote.trim().length > 0) {
    return remote.trim();
  }
  return "unknown";
}

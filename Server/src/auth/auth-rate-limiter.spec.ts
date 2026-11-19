import { HttpException } from "@nestjs/common";
import { describe, expect, it } from "vitest";
import {
  AUTH_ATTEMPT_LIMIT,
  AUTH_ATTEMPT_WINDOW_MS,
  AuthRateLimiter,
} from "./auth-rate-limiter";

describe("AuthRateLimiter", () => {
  it("allows 10 attempts in the window and rejects the next", () => {
    const limiter = new AuthRateLimiter();
    const start = 1_000_000;

    for (let attempt = 0; attempt < AUTH_ATTEMPT_LIMIT; attempt += 1) {
      limiter.consume("203.0.113.8", start + attempt);
    }

    expect(() => limiter.consume("203.0.113.8", start + 10)).toThrow(
      HttpException,
    );
    try {
      limiter.consume("203.0.113.8", start + 10);
    } catch (error) {
      expect(error).toBeInstanceOf(HttpException);
      expect((error as HttpException).getStatus()).toBe(429);
      expect((error as HttpException).getResponse()).toMatchObject({
        code: "AUTH_RATE_LIMITED",
      });
    }
  });

  it("does not share a bucket across addresses", () => {
    const limiter = new AuthRateLimiter();
    for (let attempt = 0; attempt < AUTH_ATTEMPT_LIMIT; attempt += 1) {
      limiter.consume("203.0.113.8", 1_000);
    }

    expect(() => limiter.consume("203.0.113.9", 1_000)).not.toThrow();
  });

  it("accepts another attempt after the oldest one leaves the window", () => {
    const limiter = new AuthRateLimiter();
    const start = 5_000_000;
    for (let attempt = 0; attempt < AUTH_ATTEMPT_LIMIT; attempt += 1) {
      limiter.consume("203.0.113.8", start + attempt);
    }

    expect(() =>
      limiter.consume("203.0.113.8", start + AUTH_ATTEMPT_WINDOW_MS),
    ).not.toThrow();
  });

  it("clears counters on reset", () => {
    const limiter = new AuthRateLimiter();
    for (let attempt = 0; attempt < AUTH_ATTEMPT_LIMIT; attempt += 1) {
      limiter.consume("203.0.113.8", 1_000);
    }

    limiter.reset();

    expect(() => limiter.consume("203.0.113.8", 1_000)).not.toThrow();
  });
});

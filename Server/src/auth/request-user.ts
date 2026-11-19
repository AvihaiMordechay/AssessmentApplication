import { HttpStatus } from "@nestjs/common";
import type { User } from "@assessment/shared";
import type { Request } from "express";
import { apiException } from "./auth.errors";

declare global {
  // Express merges request fields through this namespace.
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: User;
    }
  }
}

export function attachUser(request: Request, user: User): void {
  request.user = user;
}

export function currentUser(request: Request): User {
  const user = request.user;
  if (!user) {
    throw apiException(
      HttpStatus.UNAUTHORIZED,
      "UNAUTHENTICATED",
      "Authentication is required.",
    );
  }
  return user;
}

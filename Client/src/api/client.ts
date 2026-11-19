import {
  apiErrorSchema,
  forgotPasswordAcceptedSchema,
  healthResponseSchema,
  loginResponseSchema,
  userSchema,
  type ConfirmForgotPasswordRequest,
  type ForgotPasswordAccepted,
  type ForgotPasswordRequest,
  type HealthResponse,
  type LoginRequest,
  type LoginResponse,
  type User,
} from "@assessment/shared";

interface ResponseSchema<T> {
  safeParse(
    data: unknown,
  ): { success: true; data: T } | { success: false; error: unknown };
}

type HttpMethod = "GET" | "POST" | "PATCH" | "PUT" | "DELETE";

interface RequestOptions<T> {
  method: HttpMethod;
  body?: unknown;
  schema?: ResponseSchema<T>;
  signal?: AbortSignal;
}

export class ApiRequestError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details: Record<string, unknown>;

  constructor(
    status: number,
    code: string,
    message: string,
    details: Record<string, unknown>,
  ) {
    super(message);
    this.name = "ApiRequestError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export function getHealth(signal?: AbortSignal): Promise<HealthResponse> {
  return requestJson("/api/v1/health", {
    method: "GET",
    schema: healthResponseSchema,
    ...(signal ? { signal } : {}),
  });
}

export function getMe(signal?: AbortSignal): Promise<User> {
  return requestJson("/api/v1/me", {
    method: "GET",
    schema: userSchema,
    ...(signal ? { signal } : {}),
  });
}

export function login(body: LoginRequest): Promise<LoginResponse> {
  return requestJson("/api/v1/auth/login", {
    method: "POST",
    body,
    schema: loginResponseSchema,
  });
}

export function logout(): Promise<void> {
  return requestJson("/api/v1/auth/logout", { method: "POST" });
}

export function requestPasswordReset(
  body: ForgotPasswordRequest,
): Promise<ForgotPasswordAccepted> {
  return requestJson("/api/v1/auth/forgot-password", {
    method: "POST",
    body,
    schema: forgotPasswordAcceptedSchema,
  });
}

export function confirmPasswordReset(
  body: ConfirmForgotPasswordRequest,
): Promise<void> {
  return requestJson("/api/v1/auth/forgot-password/confirm", {
    method: "POST",
    body,
  });
}

async function requestJson<T>(
  path: string,
  options: RequestOptions<T>,
): Promise<T> {
  const headers: Record<string, string> = { Accept: "application/json" };
  if (options.method !== "GET") {
    headers["X-Assessment-Request"] = "1";
  }
  if (options.body !== undefined) {
    headers["Content-Type"] = "application/json";
  }

  const response = await fetch(`${apiBaseUrl()}${path}`, {
    method: options.method,
    credentials: "include",
    headers,
    ...(options.body !== undefined
      ? { body: JSON.stringify(options.body) }
      : {}),
    ...(options.signal ? { signal: options.signal } : {}),
  });

  if (response.status === 204) {
    return undefined as T;
  }

  const payload: unknown = await readJson(response);

  if (!response.ok) {
    const parsed = apiErrorSchema.safeParse(payload);
    if (parsed.success) {
      throw new ApiRequestError(
        response.status,
        parsed.data.code,
        parsed.data.message,
        parsed.data.details,
      );
    }
    throw new ApiRequestError(
      response.status,
      "HTTP_ERROR",
      "Request failed.",
      {},
    );
  }

  if (!options.schema) {
    return undefined as T;
  }

  const parsed = options.schema.safeParse(payload);
  if (!parsed.success) {
    throw new ApiRequestError(
      response.status,
      "HTTP_ERROR",
      "Response did not match the expected contract.",
      {},
    );
  }

  return parsed.data;
}

function apiBaseUrl(): string {
  const value = import.meta.env.VITE_API_BASE_URL;
  if (!value) {
    throw new Error("VITE_API_BASE_URL is not set.");
  }
  return value.replace(/\/$/, "");
}

async function readJson(response: Response): Promise<unknown> {
  const text = await response.text();
  if (text.length === 0) {
    return null;
  }
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return null;
  }
}

import { z } from "zod";

const nodeEnvSchema = z.enum(["development", "test", "production"]);

const sessionEncryptionKeySchema = z
  .base64()
  .refine((value) => Buffer.from(value, "base64").length === 32);

const cookieSecureSchema = z
  .enum(["true", "false"])
  .transform((value) => value === "true");

const envSchema = z.object({
  DATABASE_URL: z.string().min(1),
  CLIENT_ORIGIN: z
    .string()
    .min(1)
    .refine((value) => isHttpOrigin(value), {
      message: "CLIENT_ORIGIN must be an http(s) URL.",
    }),
  PORT: z.preprocess(
    (value) => (value === undefined || value === "" ? "3000" : value),
    z.coerce.number().int().positive(),
  ),
  NODE_ENV: z.preprocess(
    (value) => (value === undefined || value === "" ? "development" : value),
    nodeEnvSchema,
  ),
  COGNITO_REGION: z.string().min(1),
  COGNITO_USER_POOL_ID: z.string().min(1),
  COGNITO_CLIENT_ID: z.string().min(1),
  COGNITO_CLIENT_SECRET: z.string().min(1),
  SESSION_ENCRYPTION_KEY: sessionEncryptionKeySchema,
  COOKIE_SECURE: cookieSecureSchema,
});

export type Env = z.infer<typeof envSchema>;

export class EnvValidationError extends Error {
  constructor(fields: string[]) {
    super(`Invalid environment. Missing or invalid: ${fields.join(", ")}`);
    this.name = "EnvValidationError";
  }
}

export function parseEnv(source: NodeJS.ProcessEnv): Env {
  const parsed = envSchema.safeParse({
    DATABASE_URL: source.DATABASE_URL,
    CLIENT_ORIGIN: source.CLIENT_ORIGIN,
    PORT: source.PORT,
    NODE_ENV: source.NODE_ENV,
    COGNITO_REGION: source.COGNITO_REGION,
    COGNITO_USER_POOL_ID: source.COGNITO_USER_POOL_ID,
    COGNITO_CLIENT_ID: source.COGNITO_CLIENT_ID,
    COGNITO_CLIENT_SECRET: source.COGNITO_CLIENT_SECRET,
    SESSION_ENCRYPTION_KEY: source.SESSION_ENCRYPTION_KEY,
    COOKIE_SECURE: source.COOKIE_SECURE,
  });

  if (!parsed.success) {
    const fields = [
      ...new Set(parsed.error.issues.map((issue) => fieldName(issue.path))),
    ];
    throw new EnvValidationError(fields);
  }

  return parsed.data;
}

function fieldName(path: PropertyKey[]): string {
  const first = path[0];
  return typeof first === "string" ? first : "environment";
}

function isHttpOrigin(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}

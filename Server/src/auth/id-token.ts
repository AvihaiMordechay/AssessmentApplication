export class IdTokenError extends Error {
  constructor() {
    super("ID token could not be read.");
    this.name = "IdTokenError";
  }
}

export interface IdTokenClaims {
  sub: string;
  email: string;
  name: string | null;
}

export function readIdToken(idToken: string): IdTokenClaims {
  const payload = decodePayload(idToken);
  const sub = readClaim(payload, "sub");
  const email = readClaim(payload, "email");
  if (!sub || !email) throw new IdTokenError();
  return {
    sub,
    email,
    name: readClaim(payload, "name"),
  };
}

function decodePayload(idToken: string): Record<string, unknown> {
  const parts = idToken.split(".");
  const encoded = parts[1];
  if (parts.length !== 3 || !encoded) throw new IdTokenError();

  try {
    const json = Buffer.from(encoded, "base64url").toString("utf8");
    const payload: unknown = JSON.parse(json);
    if (
      typeof payload !== "object" ||
      payload === null ||
      Array.isArray(payload)
    ) {
      throw new IdTokenError();
    }
    return payload as Record<string, unknown>;
  } catch (error) {
    if (error instanceof IdTokenError) throw error;
    throw new IdTokenError();
  }
}

function readClaim(
  payload: Record<string, unknown>,
  key: string,
): string | null {
  const value = payload[key];
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

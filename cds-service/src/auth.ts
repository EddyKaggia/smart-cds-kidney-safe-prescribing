import { createRemoteJWKSet, decodeJwt, decodeProtectedHeader, jwtVerify, type JWTVerifyGetKey } from "jose";

/**
 * CDS Hooks 2.0, "Trusting CDS Clients": the EHR signs each call with a JWT (Authorization:
 * Bearer). The service checks the signature against the keys of an issuer it trusts, that the
 * audience is the service being called, that it is fresh (at most 5 minutes old), and that its
 * jti has not been used before.
 */

export type KeyResolver = (issuer: string) => JWTVerifyGetKey | undefined;

/** Keys fetched from each trusted issuer's JWKS URL (cached by jose). */
export function remoteKeys(trustedIssuers: Record<string, string>): KeyResolver {
  const sets = new Map(Object.entries(trustedIssuers).map(([iss, url]) => [iss, createRemoteJWKSet(new URL(url))]));
  return (issuer) => sets.get(issuer);
}

export type AuthResult = { ok: true; issuer: string; client?: string } | { ok: false; reason: string };

/** Remembers each jti until its token expires, to refuse a replayed call. */
export class ReplayGuard {
  private seen = new Map<string, number>();

  constructor(private readonly now: () => number = Date.now) {}

  /** True the first time a jti is seen. */
  firstUse(jti: string, expiresAtSeconds: number): boolean {
    const now = this.now();
    for (const [id, expiry] of this.seen) if (expiry * 1000 < now) this.seen.delete(id);
    if (this.seen.has(jti)) return false;
    this.seen.set(jti, expiresAtSeconds);
    return true;
  }
}

export async function verifyClient(
  authorization: string | undefined,
  audiences: string[],
  keys: KeyResolver,
  replay: ReplayGuard,
): Promise<AuthResult> {
  const token = /^Bearer\s+(.+)$/i.exec(authorization ?? "")?.[1];
  if (!token) return { ok: false, reason: "no bearer token" };

  let issuer: string | undefined;
  try {
    issuer = decodeJwt(token).iss;
  } catch {
    return { ok: false, reason: "malformed token" };
  }
  const key = issuer ? keys(issuer) : undefined;
  if (!issuer || !key) {
    // Naming the issuer and its key URL (jku) tells an operator what to add to the trust list.
    const jku = safeJku(token);
    return { ok: false, reason: `issuer not trusted: ${issuer ?? "(none)"}${jku ? `, jku ${jku}` : ""}` };
  }

  try {
    const { payload } = await jwtVerify(token, key, {
      issuer,
      audience: audiences,
      maxTokenAge: "5m",
      requiredClaims: ["iss", "aud", "exp", "iat", "jti"],
    });
    if (!replay.firstUse(payload.jti!, payload.exp!)) return { ok: false, reason: "token already used" };
    return { ok: true, issuer, ...(payload.sub ? { client: payload.sub } : {}) };
  } catch (e) {
    return { ok: false, reason: e instanceof Error ? e.message : "invalid token" };
  }
}

function safeJku(token: string): string | undefined {
  try {
    const { jku } = decodeProtectedHeader(token);
    return typeof jku === "string" ? jku : undefined;
  } catch {
    return undefined;
  }
}

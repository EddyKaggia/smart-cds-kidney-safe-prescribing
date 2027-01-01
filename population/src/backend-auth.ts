import { SignJWT } from "jose";
import type { SigningKey } from "./keys";

/**
 * SMART Backend Services (client_credentials with a signed JWT client assertion): how a job with
 * no user signs in. Discovers the token endpoint from the FHIR server's SMART configuration,
 * and keeps the access token until shortly before it expires.
 */
export interface BackendAuthOptions {
  fhirBaseUrl: string;
  clientId: string;
  scopes: string;
  key: SigningKey;
  fetch: typeof fetch;
  timeoutMs: number;
  now?: () => number;
}

export class AuthError extends Error {}

const ASSERTION_TYPE = "urn:ietf:params:oauth:client-assertion-type:jwt-bearer";
/** SMART: the assertion's exp is at most five minutes ahead. */
const ASSERTION_LIFETIME_S = 300;
/** Renew this long before the token expires, so a run never uses one that lapses midway. */
const RENEW_BEFORE_MS = 60_000;

export class BackendServicesClient {
  private tokenEndpoint?: string;
  private token?: { value: string; expiresAt: number; scope: string };
  /** A token request in progress, shared by everyone who asks meanwhile. */
  private pending?: Promise<{ value: string; expiresAt: number; scope: string }>;
  private readonly now: () => number;

  constructor(private readonly options: BackendAuthOptions) {
    this.now = options.now ?? Date.now;
  }

  /**
   * A valid access token, requesting a new one if needed. Requests made at the same time (the
   * job searches in parallel) share one token request.
   */
  async accessToken(): Promise<string> {
    if (this.token && this.now() < this.token.expiresAt - RENEW_BEFORE_MS) return this.token.value;
    this.pending ??= this.requestToken().finally(() => {
      delete this.pending;
    });
    return (await this.pending).value;
  }

  /** Forget the token, e.g. after the FHIR server rejected it. */
  invalidate(): void {
    delete this.token;
  }

  get grantedScopes(): string | undefined {
    return this.token?.scope;
  }

  private async discoverTokenEndpoint(): Promise<string> {
    if (this.tokenEndpoint) return this.tokenEndpoint;
    const url = `${this.options.fhirBaseUrl}/.well-known/smart-configuration`;
    const response = await this.options.fetch(url, { headers: { Accept: "application/json" }, signal: AbortSignal.timeout(this.options.timeoutMs) });
    if (!response.ok) throw new AuthError(`SMART configuration: HTTP ${response.status}`);
    const config = (await response.json()) as { token_endpoint?: unknown; grant_types_supported?: unknown };
    if (typeof config.token_endpoint !== "string") throw new AuthError("SMART configuration has no token_endpoint");
    if (Array.isArray(config.grant_types_supported) && !config.grant_types_supported.includes("client_credentials")) {
      throw new AuthError("The authorisation server does not offer client_credentials (Backend Services)");
    }
    return (this.tokenEndpoint = config.token_endpoint);
  }

  private async requestToken(): Promise<{ value: string; expiresAt: number; scope: string }> {
    const tokenEndpoint = await this.discoverTokenEndpoint();
    const { key, clientId } = this.options;
    const issuedAt = Math.floor(this.now() / 1000);
    const assertion = await new SignJWT({})
      .setProtectedHeader({ alg: key.alg, kid: key.kid, typ: "JWT" })
      .setIssuer(clientId)
      .setSubject(clientId)
      .setAudience(tokenEndpoint)
      .setIssuedAt(issuedAt)
      .setExpirationTime(issuedAt + ASSERTION_LIFETIME_S)
      .setJti(crypto.randomUUID())
      .sign(key.privateKey);

    const response = await this.options.fetch(tokenEndpoint, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
      body: new URLSearchParams({ grant_type: "client_credentials", scope: this.options.scopes, client_assertion_type: ASSERTION_TYPE, client_assertion: assertion }),
      signal: AbortSignal.timeout(this.options.timeoutMs),
    });
    const body = (await response.json().catch(() => ({}))) as { access_token?: unknown; expires_in?: unknown; scope?: unknown; error?: unknown; error_description?: unknown };
    if (!response.ok || typeof body.access_token !== "string") {
      // The OAuth error fields say what the server objected to; they hold no secrets.
      const reason = [body.error, body.error_description].filter((s) => typeof s === "string").join(": ");
      throw new AuthError(`Token request refused (HTTP ${response.status})${reason ? `: ${reason}` : ""}`);
    }
    const expiresIn = typeof body.expires_in === "number" ? body.expires_in : 300;
    this.token = { value: body.access_token, expiresAt: this.now() + expiresIn * 1000, scope: typeof body.scope === "string" ? body.scope : this.options.scopes };
    return this.token;
  }
}

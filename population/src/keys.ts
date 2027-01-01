import { readFile } from "node:fs/promises";
import { exportJWK, generateKeyPair, importJWK, type CryptoKey, type JWK } from "jose";

/**
 * The job's signing key. SMART Backend Services authenticates with a JWT signed by a private key
 * that never leaves the job; the authorisation server checks it against the public key, which
 * the job publishes as a JWKS (RS384 or ES384, the algorithms SMART requires servers to support).
 */
export interface SigningKey {
  privateKey: CryptoKey;
  kid: string;
  alg: "RS384" | "ES384";
  /** The public half, as served at /.well-known/jwks.json. */
  publicJwks: { keys: JWK[] };
}

const ALGORITHMS = new Set(["RS384", "ES384"]);

export async function generateSigningJwk(alg: "RS384" | "ES384" = "ES384"): Promise<JWK> {
  const { privateKey } = await generateKeyPair(alg, { extractable: true });
  const jwk = await exportJWK(privateKey);
  return { ...jwk, alg, kid: crypto.randomUUID(), use: "sig" };
}

export async function signingKeyFrom(jwk: JWK): Promise<SigningKey> {
  if (!jwk.alg || !ALGORITHMS.has(jwk.alg)) throw new Error("The private key must be a JWK with alg RS384 or ES384");
  if (!jwk.kid) throw new Error("The private key must have a kid");
  if (!jwk.d) throw new Error("The key file holds a public key: the job needs the private key");
  const privateKey = (await importJWK(jwk, jwk.alg)) as CryptoKey;
  const { d: _d, p: _p, q: _q, dp: _dp, dq: _dq, qi: _qi, key_ops: _ops, ...publicJwk } = jwk;
  return {
    privateKey,
    kid: jwk.kid,
    alg: jwk.alg as SigningKey["alg"],
    publicJwks: { keys: [{ ...publicJwk, key_ops: ["verify"] }] },
  };
}

export async function loadSigningKey(options: { privateKeyFile?: string; devGenerateKey: boolean }): Promise<SigningKey> {
  if (options.privateKeyFile) return signingKeyFrom(JSON.parse(await readFile(options.privateKeyFile, "utf8")) as JWK);
  if (options.devGenerateKey) return signingKeyFrom(await generateSigningJwk());
  throw new Error("No signing key: set POP_PRIVATE_KEY_FILE (from `npm run keygen -w population`), or POP_DEV_GENERATE_KEY=true for local development");
}

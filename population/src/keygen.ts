/**
 * Writes a new private signing key (JWK) for the job, and prints the public JWKS to register
 * with the EHR. Usage: npm run keygen -w population -- keys/population-key.json [RS384|ES384]
 */
import { mkdir, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { generateSigningJwk, signingKeyFrom } from "./keys";

const [file = "keys/population-key.json", alg = "ES384"] = process.argv.slice(2);
if (alg !== "RS384" && alg !== "ES384") throw new Error("alg must be RS384 or ES384");
const jwk = await generateSigningJwk(alg);
await mkdir(dirname(file), { recursive: true });
await writeFile(file, JSON.stringify(jwk, null, 2) + "\n", { mode: 0o600, flag: "wx" });
const { publicJwks } = await signingKeyFrom(jwk);
console.error(`Private key written to ${file}. Keep it secret: never commit it (population/keys/ is in .gitignore).`);
console.error("Public JWKS to register with the EHR, or serve at /.well-known/jwks.json:");
console.log(JSON.stringify(publicJwks, null, 2));

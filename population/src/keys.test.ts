import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { generateSigningJwk, loadSigningKey, signingKeyFrom } from "./keys";

const dir = await mkdtemp(join(tmpdir(), "population-keys-"));
afterAll(() => rm(dir, { recursive: true, force: true }));

describe("the signing key", () => {
  it.each(["RS384", "ES384"] as const)("loads a %s private key from a file", async (alg) => {
    const file = join(dir, `${alg}.json`);
    await writeFile(file, JSON.stringify(await generateSigningJwk(alg)));
    const key = await loadSigningKey({ privateKeyFile: file, devGenerateKey: false });
    expect(key.alg).toBe(alg);
    expect(key.publicJwks.keys[0]).not.toHaveProperty("d");
    expect(key.publicJwks.keys[0]).toMatchObject({ kid: key.kid, key_ops: ["verify"] });
  });

  it("refuses a public key, a key without kid, and other algorithms", async () => {
    const jwk = await generateSigningJwk();
    const { d: _, ...publicOnly } = jwk;
    await expect(signingKeyFrom(publicOnly)).rejects.toThrow("private key");
    await expect(signingKeyFrom({ ...jwk, kid: undefined })).rejects.toThrow("kid");
    await expect(signingKeyFrom({ ...jwk, alg: "RS256" })).rejects.toThrow("RS384 or ES384");
  });

  it("needs a key file unless development mode generates one", async () => {
    await expect(loadSigningKey({ devGenerateKey: false })).rejects.toThrow("POP_PRIVATE_KEY_FILE");
    expect((await loadSigningKey({ devGenerateKey: true })).alg).toBe("ES384");
  });
});

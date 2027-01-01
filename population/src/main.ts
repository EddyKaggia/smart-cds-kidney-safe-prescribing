import { buildApp } from "./app";
import { configFromEnv } from "./config";
import { loadSigningKey } from "./keys";

const config = configFromEnv();
const key = await loadSigningKey(config);
const app = buildApp(config, { key, logger: true });

if (!config.privateKeyFile) {
  app.log.warn("POP_DEV_GENERATE_KEY is on: a throwaway signing key was generated. For local development only.");
}

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => void app.close().then(() => process.exit(0)));
}

await app.listen({ port: config.port, host: config.host });
app.log.info({ fhirServer: new URL(config.fhirBaseUrl).origin, clientId: config.clientId }, "population service started");

// The authorisation server fetches the JWKS from this service, so the first run waits until it is listening.
if (config.runOnStart) void app.runNow();
if (config.refreshMinutes > 0) setInterval(() => void app.runNow(), config.refreshMinutes * 60_000).unref();

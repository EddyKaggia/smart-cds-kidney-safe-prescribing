import { buildApp } from "./app";
import { configFromEnv } from "./config";

const config = configFromEnv();
const app = buildApp(config, { logger: true });

if (config.allowUnauthenticated) {
  app.log.warn("CDS_ALLOW_UNAUTHENTICATED is on: calls without a JWT are accepted. For local development only.");
}

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => void app.close().then(() => process.exit(0)));
}

await app.listen({ port: config.port, host: config.host });

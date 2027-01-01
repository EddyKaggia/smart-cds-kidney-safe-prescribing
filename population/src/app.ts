import cors from "@fastify/cors";
import Fastify, { type FastifyInstance } from "fastify";
import { BackendServicesClient } from "./backend-auth";
import type { Config } from "./config";
import { FhirReader } from "./fhir";
import { runReviewList, type ReviewList } from "./job";
import type { SigningKey } from "./keys";

export interface Dependencies {
  key: SigningKey;
  fetch?: typeof fetch;
  /** Today's date, YYYY-MM-DD. */
  today?: () => string;
  logger?: boolean;
}

type Status = { state: "idle" | "running" } & { lastError?: string; lastRun?: string };

/**
 * The population service: publishes its public keys, runs the review list job, and serves the
 * latest list to the admin view. The list names patients, so this API belongs on an internal
 * network behind the organisation's sign-in (see ARCHITECTURE, Security).
 */
export function buildApp(config: Config, deps: Dependencies): FastifyInstance & { runNow(): Promise<void> } {
  const app = Fastify({ logger: deps.logger ?? false });
  const fetchFn = deps.fetch ?? fetch;
  const today = deps.today ?? (() => new Date().toISOString().slice(0, 10));
  const auth = new BackendServicesClient({ fhirBaseUrl: config.fhirBaseUrl, clientId: config.clientId, scopes: config.scopes, key: deps.key, fetch: fetchFn, timeoutMs: config.fhirTimeoutMs });
  const fhir = new FhirReader({ baseUrl: config.fhirBaseUrl, auth, fetch: fetchFn, timeoutMs: config.fhirTimeoutMs });

  let latest: ReviewList | undefined;
  const status: Status = { state: "idle" };
  let running: Promise<void> | undefined;

  const runNow = () => {
    running ??= (async () => {
      status.state = "running";
      try {
        latest = await runReviewList({ fhir, fhirBaseUrl: config.fhirBaseUrl, concurrency: config.concurrency, today: today() });
        delete status.lastError;
        // Counts only: no patient data in the logs.
        app.log.info({ candidates: latest.candidates, listed: latest.rows.length, failed: latest.failed, durationMs: latest.durationMs, scopes: auth.grantedScopes }, "review list updated");
      } catch (e) {
        status.lastError = e instanceof Error ? e.message : String(e);
        app.log.error({ error: status.lastError }, "review list failed");
      } finally {
        status.state = "idle";
        status.lastRun = new Date().toISOString();
        running = undefined;
      }
    })();
    return running;
  };

  if (config.corsOrigins === "*" || config.corsOrigins.length > 0) void app.register(cors, { origin: config.corsOrigins, methods: ["GET", "POST"] });

  app.get("/healthz", async () => ({ status: "ok" }));

  // The authorisation server fetches this to check the job's signed assertions.
  app.get("/.well-known/jwks.json", async (_, reply) => reply.header("Cache-Control", "max-age=300").send(deps.key.publicJwks));

  app.get("/api/review-list", async (_, reply) => {
    reply.header("Cache-Control", "no-store");
    return { status, list: latest ?? null };
  });

  app.post("/api/review-list/run", async (_, reply) => {
    void runNow();
    return reply.code(202).send({ status });
  });

  return Object.assign(app, { runNow });
}

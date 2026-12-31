import { randomUUID } from "node:crypto";
import cors from "@fastify/cors";
import Fastify, { type FastifyInstance } from "fastify";
import { RULES_VERSION } from "@kidney/rules";
import { ReplayGuard, remoteKeys, verifyClient, type KeyResolver } from "./auth";
import type { FeedbackRequest, HookRequest, ServiceDefinition } from "./cds-hooks";
import type { Config } from "./config";
import { FeedbackLog } from "./feedback";
import { orderSignCards, type IssuedCard } from "./hooks/order-sign";
import { patientViewCards } from "./hooks/patient-view";
import { PREFETCH, loadInputs, type PrefetchKey } from "./prefetch";

interface Service {
  definition: ServiceDefinition;
  keys: PrefetchKey[];
  run(request: HookRequest, inputs: Awaited<ReturnType<typeof loadInputs>>, today: string): IssuedCard[];
}

export interface Dependencies {
  keys?: KeyResolver;
  fetch?: typeof fetch;
  /** Today's date, YYYY-MM-DD. */
  today?: () => string;
  newId?: () => string;
  logger?: boolean;
}

const prefetchFor = (keys: PrefetchKey[]) => Object.fromEntries(keys.map((k) => [k, PREFETCH[k]]));

export function buildApp(config: Config, deps: Dependencies = {}): FastifyInstance {
  const app = Fastify({ logger: deps.logger ?? false });
  const keys = deps.keys ?? remoteKeys(config.trustedIssuers);
  const replay = new ReplayGuard();
  const feedback = new FeedbackLog();
  const today = deps.today ?? (() => new Date().toISOString().slice(0, 10));
  const newId = deps.newId ?? randomUUID;
  const fetchFn = deps.fetch ?? fetch;

  const services: Service[] = [
    {
      keys: ["patient", "labs", "conditions", "medications"],
      definition: {
        hook: "order-sign",
        id: "kidney-order-sign",
        title: "Kidney-safe prescribing",
        description: "Checks medications being signed against the patient's kidney function (eGFR or creatinine clearance): metformin, NSAIDs, gabapentin.",
        prefetch: {},
        usageRequirements: "Needs the patient's kidney results, problem list and active medications (prefetched).",
      },
      run: (request, inputs, day) => {
        const drafts = (request.context.draftOrders?.entry ?? [])
          .map((e) => e.resource)
          .filter((r): r is fhir4.MedicationRequest => r?.resourceType === "MedicationRequest");
        return drafts.length === 0 ? [] : orderSignCards(inputs, drafts, { patientId: request.context.patientId, today: day, appLaunchUrl: config.appLaunchUrl, newId });
      },
    },
    {
      keys: ["patient", "labs", "conditions"],
      definition: {
        hook: "patient-view",
        id: "kidney-patient-view",
        title: "CKD not on the problem list",
        description: "When a chart is opened, says if the patient meets the KDIGO definition of CKD but CKD is not on the problem list.",
        prefetch: {},
      },
      run: (request, inputs, day) =>
        patientViewCards(inputs, { patientId: request.context.patientId, encounterId: request.context.encounterId, today: day, appLaunchUrl: config.appLaunchUrl, newId }),
    },
  ];
  for (const s of services) s.definition.prefetch = prefetchFor(s.keys);
  const serviceById = new Map(services.map((s) => [s.definition.id, s]));

  app.register(cors, {
    origin: config.corsOrigins === "*" ? true : config.corsOrigins,
    methods: ["GET", "POST", "OPTIONS"],
    allowedHeaders: ["Authorization", "Content-Type"],
  });

  /**
   * CDS Hooks 2.0: the EHR's JWT must verify. A development deployment can allow unauthenticated
   * calls: then a call with no token, or a token that does not verify, is still answered, with a
   * warning in the log. (The public CDS Hooks Sandbox signs its calls, but the key URL it names
   * returns 404, so its tokens cannot be verified.)
   */
  async function authorised(authorization: string | undefined, serviceId: string, log: { warn: (o: object, m: string) => void }): Promise<{ ok: true } | { ok: false; reason: string }> {
    if (config.allowUnauthenticated && !authorization) return { ok: true };
    const serviceUrl = `${config.publicUrl}/cds-services/${serviceId}`;
    const result = await verifyClient(authorization, [serviceUrl, `${serviceUrl}/feedback`], keys, replay);
    if (!result.ok && config.allowUnauthenticated) {
      log.warn({ reason: result.reason }, "token not verified; accepted because CDS_ALLOW_UNAUTHENTICATED is on");
      return { ok: true };
    }
    return result;
  }

  app.get("/healthz", async () => ({ status: "ok", rules: RULES_VERSION }));

  app.get("/cds-services", async () => ({ services: services.map((s) => s.definition) }));

  app.post<{ Params: { id: string }; Body: HookRequest }>(
    "/cds-services/:id",
    {
      schema: {
        body: {
          type: "object",
          required: ["hook", "hookInstance", "context"],
          properties: {
            hook: { type: "string" },
            hookInstance: { type: "string" },
            fhirServer: { type: "string" },
            context: { type: "object", required: ["patientId"], properties: { patientId: { type: "string", minLength: 1 } } },
          },
        },
      },
    },
    async (request, reply) => {
      const service = serviceById.get(request.params.id);
      if (!service) return reply.code(404).send({ error: "Unknown CDS service" });
      const auth = await authorised(request.headers.authorization, service.definition.id, request.log);
      if (!auth.ok) {
        request.log.warn({ reason: auth.reason }, "rejected hook call");
        return reply.code(401).send({ error: "Unauthorised" });
      }
      if (request.body.hook !== service.definition.hook) {
        return reply.code(400).send({ error: `This service answers ${service.definition.hook}, not ${request.body.hook}` });
      }

      // Fail open: any error or a slow answer means no cards, never a blocked order.
      const work = (async () => {
        const inputs = await loadInputs(request.body, service.keys, {
          fetch: fetchFn,
          allowedFhirServers: config.allowedFhirServers,
          timeoutMs: config.fhirTimeoutMs,
        });
        return service.run(request.body, inputs, today());
      })();
      let timer: NodeJS.Timeout | undefined;
      const timeout = new Promise<"timeout">((resolve) => (timer = setTimeout(() => resolve("timeout"), config.hookBudgetMs)));
      try {
        const issued = await Promise.race([work, timeout]);
        if (issued === "timeout") {
          request.log.warn({ hookInstance: request.body.hookInstance }, "hook timed out, no cards");
          return { cards: [] };
        }
        for (const i of issued) feedback.issued(i.card.uuid, i.ruleIds);
        request.log.info({ hookInstance: request.body.hookInstance, cards: issued.length }, "hook answered");
        return { cards: issued.map((i) => i.card) };
      } catch (e) {
        // The message only: errors here never include patient data, but bodies could.
        request.log.warn({ hookInstance: request.body.hookInstance, error: e instanceof Error ? e.message : String(e) }, "hook failed, no cards");
        return { cards: [] };
      } finally {
        clearTimeout(timer);
        work.catch(() => {});
      }
    },
  );

  app.post<{ Params: { id: string }; Body: FeedbackRequest }>(
    "/cds-services/:id/feedback",
    { schema: { body: { type: "object", required: ["feedback"], properties: { feedback: { type: "array" } } } } },
    async (request, reply) => {
      if (!serviceById.has(request.params.id)) return reply.code(404).send({ error: "Unknown CDS service" });
      const auth = await authorised(request.headers.authorization, request.params.id, request.log);
      if (!auth.ok) return reply.code(401).send({ error: "Unauthorised" });
      feedback.record(request.body);
      return {};
    },
  );

  /** Counts per rule: issued, accepted, overridden and why. No patient data. */
  app.get("/feedback-summary", async () => ({ rules: feedback.summary() }));

  return app;
}

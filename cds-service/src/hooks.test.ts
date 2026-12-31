import { describe, expect, it } from "vitest";
import { buildApp } from "./app";
import type { Card, HookRequest } from "./cds-hooks";
import { draft, orderSign, patientView, sequentialIds, testConfig } from "./test-helpers";

const app = () => buildApp(testConfig(), { today: () => "2026-12-30", newId: sequentialIds() });

async function cardsFor(request: HookRequest, service: string): Promise<Card[]> {
  const response = await app().inject({ method: "POST", url: `/cds-services/${service}`, payload: request });
  expect(response.statusCode).toBe(200);
  return (response.json() as { cards: Card[] }).cards;
}

describe("discovery", () => {
  it("lists both services with prefetch templates using the patient token", async () => {
    const response = await app().inject({ method: "GET", url: "/cds-services" });
    const { services } = response.json() as { services: { id: string; hook: string; prefetch: Record<string, string> }[] };

    expect(services.map((s) => [s.id, s.hook])).toEqual([["kidney-order-sign", "order-sign"], ["kidney-patient-view", "patient-view"]]);
    const [orderSignService, patientViewService] = services;
    expect(Object.keys(orderSignService!.prefetch)).toEqual(["patient", "labs", "conditions", "medications"]);
    expect(orderSignService!.prefetch.patient).toBe("Patient/{{context.patientId}}");
    expect(orderSignService!.prefetch.medications).toBe("MedicationRequest?patient={{context.patientId}}&status=active&_count=100");
    expect(Object.keys(patientViewService!.prefetch)).toEqual(["patient", "labs", "conditions"]);
  });
});

describe("order-sign", () => {
  it("Mensah, eGFR 24: metformin is a critical card with one-click removal", async () => {
    const [card, ...rest] = await cardsFor(orderSign("mensah", draft("draft-1", "6809", "Metformin 500 mg tablet")), "kidney-order-sign");

    expect(rest).toEqual([]);
    expect(card).toMatchObject({
      summary: "Metformin 500 mg tablet: Contraindicated: eGFR 24 (below 30)",
      indicator: "critical",
      source: { label: "Kidney-Safe Prescribing (rules 0.1.0)", topic: { code: "metformin-egfr" } },
      selectionBehavior: "at-most-one",
      links: [{ label: "Open Kidney Dashboard", url: "https://app.test/launch", type: "smart" }],
    });
    expect(card!.suggestions).toEqual([{
      label: "Remove the Metformin 500 mg tablet order",
      uuid: expect.any(String),
      isRecommended: true,
      actions: [{ type: "delete", description: "Remove the Metformin 500 mg tablet order", resourceId: ["MedicationRequest/draft-1"] }],
    }]);
    expect(card!.overrideReasons!.map((r) => r.code)).toContain("benefit-outweighs-risk");
    expect(card!.detail).toContain("risk of lactic acidosis");
  });

  it("Mensah: naproxen suggests acetaminophen instead, and names the triple whammy", async () => {
    const [card] = await cardsFor(orderSign("mensah", draft("draft-2", "7258", "Naproxen 500 mg tablet")), "kidney-order-sign");

    expect(card!.indicator).toBe("warning");
    expect(card!.summary).toBe("Naproxen 500 mg tablet: Avoid: eGFR 24 (below 30)");
    expect(card!.detail).toContain('"Triple whammy": with Lisinopril 20 mg tablet and Furosemide 40 mg tablet');
    const [replace, remove] = card!.suggestions!;
    expect(replace!.label).toBe("Replace with acetaminophen (paracetamol)");
    expect(replace!.isRecommended).toBe(true);
    expect(replace!.actions.map((a) => a.type)).toEqual(["delete", "create"]);
    expect(replace!.actions[1]!.resource).toMatchObject({
      resourceType: "MedicationRequest",
      status: "draft",
      medicationCodeableConcept: { coding: [{ code: "161", display: "acetaminophen" }] },
    });
    expect(remove!.label).toBe("Remove the Naproxen 500 mg tablet order");
  });

  it("Owusu: lisinopril and furosemide together complete a triple whammy with her naproxen", async () => {
    const cards = await cardsFor(
      orderSign("owusu", draft("d-acei", "29046", "Lisinopril 10 mg tablet"), draft("d-loop", "4603", "Furosemide 20 mg tablet")),
      "kidney-order-sign",
    );

    expect(cards).toHaveLength(1);
    expect(cards[0]!.summary).toBe('Naproxen 500 mg tablet: "Triple whammy": with Lisinopril 10 mg tablet and Furosemide 20 mg tablet');
    expect(cards[0]!.detail).toContain("Already prescribed");
    // The recent drop was already true before these orders, so it is not repeated here.
    expect(cards[0]!.detail).not.toContain("Recent drop");
    expect(cards[0]!.suggestions).toBeUndefined();
  });

  it("raises no alarm when kidney function allows the drug (Rahman, metformin) or the rule says no change (Silva, gabapentin)", async () => {
    expect(await cardsFor(orderSign("rahman", draft("d", "6809", "Metformin 500 mg tablet")), "kidney-order-sign")).toEqual([]);
    expect(await cardsFor(orderSign("silva", draft("d", "25480", "Gabapentin 300 mg capsule")), "kidney-order-sign")).toEqual([]);
  });

  it("does not repeat what was already true before the order (Mensah, a statin)", async () => {
    expect(await cardsFor(orderSign("mensah", draft("d", "83367", "Atorvastatin 20 mg tablet")), "kidney-order-sign")).toEqual([]);
  });

  it("handles product-level codes and a draft with no intent, as the CDS Hooks Sandbox sends them", async () => {
    const naproxen = draft("request-123", "198013", "unused");
    delete (naproxen as Partial<fhir4.MedicationRequest>).intent;
    naproxen.medicationCodeableConcept = { coding: [{ system: "http://www.nlm.nih.gov/research/umls/rxnorm", code: "198013", display: "Naproxen 500 MG Oral Tablet" }] };

    const [card] = await cardsFor(orderSign("mensah", naproxen), "kidney-order-sign");

    expect(card!.summary).toBe("Naproxen 500 MG Oral Tablet: Avoid: eGFR 24 (below 30)");
  });

  it("answers with no cards when there are no draft medication orders", async () => {
    expect(await cardsFor(orderSign("mensah"), "kidney-order-sign")).toEqual([]);
  });
});

describe("patient-view", () => {
  it("Mensah: CKD G4 A2 is not on his problem list, with a suggestion to add it", async () => {
    const [card, ...rest] = await cardsFor(patientView("mensah"), "kidney-patient-view");

    expect(rest).toEqual([]);
    expect(card!.indicator).toBe("info");
    expect(card!.summary).toBe("Meets the criteria for CKD G4 A2, which is not on the problem list");
    expect(card!.detail).toContain("eGFR 24 on 1 Dec 2026, uACR 110 mg/g on 1 Dec 2026");
    expect(card!.detail).toContain("Abnormal since Jun 2025");
    const action = card!.suggestions![0]!.actions[0]!;
    expect(action.type).toBe("create");
    expect(action.resource).toMatchObject({
      resourceType: "Condition",
      code: { coding: [{ system: "http://snomed.info/sct", code: "431857002" }], text: "Chronic kidney disease stage 4" },
      category: [{ coding: [{ code: "problem-list-item" }] }],
      subject: { reference: "Patient/kidney-mensah" },
      recordedDate: "2026-12-30",
    });
  });

  it("says nothing for an acute kidney injury that recovered (Owusu) or normal function (Rahman)", async () => {
    expect(await cardsFor(patientView("owusu"), "kidney-patient-view")).toEqual([]);
    expect(await cardsFor(patientView("rahman"), "kidney-patient-view")).toEqual([]);
  });

  it("says nothing once CKD is on the problem list", async () => {
    const request = patientView("mensah");
    const conditions = request.prefetch!.conditions as fhir4.Bundle;
    conditions.entry!.push({
      resource: {
        resourceType: "Condition",
        clinicalStatus: { coding: [{ code: "active" }] },
        category: [{ coding: [{ code: "problem-list-item" }] }],
        code: { coding: [{ system: "http://snomed.info/sct", code: "431857002" }] },
        subject: { reference: "Patient/kidney-mensah" },
      } as fhir4.Condition,
    });
    expect(await cardsFor(request, "kidney-patient-view")).toEqual([]);
  });
});

describe("requests", () => {
  it("refuses an unknown service, the wrong hook and a malformed body", async () => {
    const a = app();
    expect((await a.inject({ method: "POST", url: "/cds-services/nope", payload: patientView("mensah") })).statusCode).toBe(404);
    expect((await a.inject({ method: "POST", url: "/cds-services/kidney-order-sign", payload: patientView("mensah") })).statusCode).toBe(400);
    expect((await a.inject({ method: "POST", url: "/cds-services/kidney-patient-view", payload: { hook: "patient-view" } })).statusCode).toBe(400);
  });
});

import { expect, test } from "@playwright/test";
import { CDS, ehrLaunchUrl, FHIR_FOR_CDS } from "./stack";

/** The whole stack, as a clinician and a pharmacist would use it, with the curated demo patients. */

test("an EHR launch from the SMART launcher opens Mr. Mensah's kidney dashboard", async ({ page, baseURL }) => {
  await page.goto(ehrLaunchUrl(baseURL!, "kidney-mensah", "kidney-mensah-clinic-20261201"));

  await expect(page).toHaveURL(/\/index\.html/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Mr. Daniel Kofi Mensah");
  await expect(page.getByLabel("Stage G4 A2")).toBeVisible();
  await expect(page.getByText("CKD is not on the problem list").first()).toBeVisible();
  const meds = page.getByRole("region", { name: "Medication review" });
  await expect(meds.getByText("Metformin 1000 mg tablet")).toBeVisible();
  await expect(meds.getByText("Contraindicated").first()).toBeVisible();
  // The token came from a PKCE code exchange, and lives in this tab's sessionStorage only.
  expect(await page.evaluate(() => Object.keys(localStorage).length)).toBe(0);
});

test("a standalone launch signs in at the SMART launcher and lets the clinician pick the patient", async ({ page }) => {
  await page.goto("/launch.html");
  await page.getByRole("radio", { name: /Local SMART launcher/ }).check();
  await page.getByRole("button", { name: "Launch" }).click();

  // The launcher's screens, as an EHR's would be: the practitioner signs in, picks a patient,
  // and approves the app's access.
  await expect(page).toHaveURL(/localhost:9090\/provider-login/);
  await page.getByRole("button", { name: "Login" }).click();
  await expect(page).toHaveURL(/localhost:9090\/select-patient/);
  await page.getByRole("row", { name: /Mr\. Daniel Kofi Mensah/ }).click();
  await expect(page).toHaveURL(/localhost:9090\/authorize-app/);
  await page.getByRole("button", { name: "Approve" }).click();

  await expect(page).toHaveURL(/localhost:5173\/index\.html/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Mr. Daniel Kofi Mensah");
  await expect(page.getByLabel("Stage G4 A2")).toBeVisible();
});

test("signing naproxen for Mr. Mensah raises a CDS Hooks card with suggestions", async ({ request }) => {
  const response = await request.post(`${CDS}/cds-services/kidney-order-sign`, {
    data: {
      hook: "order-sign",
      hookInstance: crypto.randomUUID(),
      // No prefetch: the service fetches from the (allowed) local FHIR server.
      fhirServer: FHIR_FOR_CDS,
      context: {
        userId: "Practitioner/kidney-dr-brooks",
        patientId: "kidney-mensah",
        draftOrders: {
          resourceType: "Bundle",
          type: "collection",
          entry: [{ resource: {
            resourceType: "MedicationRequest", id: "draft-1", status: "draft", intent: "order",
            medicationCodeableConcept: { coding: [{ system: "http://www.nlm.nih.gov/research/umls/rxnorm", code: "7258", display: "naproxen" }], text: "Naproxen 500 mg tablet" },
            subject: { reference: "Patient/kidney-mensah" },
          } }],
        },
      },
    },
  });
  expect(response.ok()).toBe(true);
  const { cards } = (await response.json()) as { cards: { summary: string; indicator: string; suggestions?: { label: string }[] }[] };
  expect(cards.length).toBeGreaterThan(0);
  expect(cards[0]!.indicator).toBe("warning");
  expect(cards[0]!.summary).toContain("Naproxen");
  expect(cards[0]!.suggestions!.map((s) => s.label).join(" ")).toMatch(/acetaminophen/i);
});

test("the pharmacist's review list shows Mr. Mensah, then Mrs. Chen", async ({ page }) => {
  await page.goto("/population.html");
  const rows = page.getByRole("table", { name: /most urgent first/ }).getByRole("row");
  await expect(rows).toHaveCount(3, { timeout: 30_000 });
  await expect(rows.nth(1).getByRole("rowheader")).toContainText("Daniel Kofi Mensah");
  await expect(rows.nth(2).getByRole("rowheader")).toContainText("Mei Chen");

  await page.getByRole("button", { name: "Update now" }).click();
  await expect(page.getByRole("button", { name: "Update now" })).toBeEnabled({ timeout: 30_000 });
  await expect(rows).toHaveCount(3);
});

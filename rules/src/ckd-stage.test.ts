import { describe, expect, it } from "vitest";
import { albuminuriaCategory, assessCkd, egfrSeries, gfrCategory, latestAbnormalRun } from "./ckd-stage";
import { facts, series } from "./test-helpers";

describe("gfrCategory", () => {
  it.each([
    [120, "G1"], [90, "G1"], [89.6, "G1"], [89.4, "G2"], [60, "G2"], [59, "G3a"], [45, "G3a"],
    [44, "G3b"], [30, "G3b"], [29, "G4"], [15, "G4"], [14, "G5"], [3, "G5"],
  ] as const)("eGFR %d is %s", (egfr, category) => {
    expect(gfrCategory(egfr)).toBe(category);
  });
});

describe("albuminuriaCategory", () => {
  it.each([[5, "A1"], [29.9, "A1"], [30, "A2"], [300, "A2"], [301, "A3"]] as const)("uACR %d mg/g is %s", (uacr, category) => {
    expect(albuminuriaCategory(uacr)).toBe(category);
  });
});

describe("latestAbnormalRun", () => {
  const low = (v: number) => v < 60;

  it("is the unbroken run of abnormal results ending at the latest", () => {
    const run = latestAbnormalRun(series(["2026-01-01", 55], ["2026-02-01", 70], ["2026-03-01", 50], ["2026-07-01", 48]), low);
    expect(run).toEqual({ since: "2026-03-01", latest: "2026-07-01", days: 122, persistent: true });
  });

  it("is not persistent at exactly 3 months (90 days), only after", () => {
    expect(latestAbnormalRun(series(["2026-01-01", 50], ["2026-04-01", 50]), low)?.persistent).toBe(false);
    expect(latestAbnormalRun(series(["2026-01-01", 50], ["2026-04-02", 50]), low)?.persistent).toBe(true);
  });

  it("is undefined when the latest result is normal, or there are none", () => {
    expect(latestAbnormalRun(series(["2026-01-01", 40], ["2026-06-01", 75]), low)).toBeUndefined();
    expect(latestAbnormalRun([], low)).toBeUndefined();
  });
});

describe("egfrSeries", () => {
  it("adds a CKD-EPI 2021 value for creatinine on days with no reported eGFR", () => {
    const points = egfrSeries(facts({
      egfr: series(["2026-01-10T09:00:00Z", 50]),
      creatinine: series(["2026-01-10T09:00:00Z", 1.45], ["2026-05-10", 1.6]),
    }));
    expect(points.map((p) => [p.date, p.source])).toEqual([
      ["2026-01-10T09:00:00Z", "reported"],
      ["2026-05-10", "calculated"],
    ]);
    expect(Math.round(points[1]!.value)).toBe(46);
  });

  it("cannot calculate without the patient's sex", () => {
    const points = egfrSeries(facts({ patient: { birthDate: "1956-06-01" }, creatinine: series(["2026-05-10", 1.6]) }));
    expect(points).toEqual([]);
  });
});

describe("assessCkd", () => {
  it("is CKD when eGFR stays below 60 for more than 3 months, staged by the latest results", () => {
    const a = assessCkd(facts({
      egfr: series(["2025-06-01", 52], ["2025-12-01", 41], ["2026-06-01", 28]),
      uacr: series(["2025-06-01", 60], ["2026-06-01", 120]),
    }));
    expect(a.status).toBe("ckd");
    expect(a.stage).toBe("G4 A2");
    expect(a.reducedEgfr?.since).toBe("2025-06-01");
    expect(a.problemListGap).toBe(true);
  });

  it("does not call one low result CKD: it could be acute kidney injury", () => {
    const a = assessCkd(facts({ egfr: series(["2026-01-01", 85], ["2026-11-10", 28]) }));
    expect(a.status).toBe("unconfirmed");
    expect(a.gfr).toBe("G4");
    expect(a.problemListGap).toBe(false);
  });

  it("is not CKD once kidney function has recovered", () => {
    const a = assessCkd(facts({ egfr: series(["2026-01-01", 85], ["2026-11-10", 28], ["2026-12-05", 76]) }));
    expect(a.status).toBe("no-ckd");
    expect(a.stage).toBe("G2");
  });

  it("is CKD with normal eGFR when albuminuria persists (G1/G2 with A2 or A3)", () => {
    const a = assessCkd(facts({ egfr: series(["2026-06-01", 95]), uacr: series(["2026-01-01", 45], ["2026-06-01", 60]) }));
    expect(a.status).toBe("ckd");
    expect(a.stage).toBe("G1 A2");
  });

  it("G1 or G2 without albuminuria is not CKD", () => {
    expect(assessCkd(facts({ egfr: series(["2025-01-01", 70], ["2026-01-01", 68]) })).status).toBe("no-ckd");
  });

  it("finds CKD already on the problem list", () => {
    const a = assessCkd(facts({
      egfr: series(["2025-01-01", 40], ["2026-01-01", 38]),
      conditions: [{ id: "c1", name: "Chronic kidney disease stage 3b", isCkd: true }],
    }));
    expect(a.ckdOnProblemList?.name).toBe("Chronic kidney disease stage 3b");
    expect(a.problemListGap).toBe(false);
  });

  it("says when there is nothing to go on", () => {
    expect(assessCkd(facts()).status).toBe("no-results");
  });
});

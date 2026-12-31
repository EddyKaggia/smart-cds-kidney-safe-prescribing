import { describe, expect, it } from "vitest";
import { ageOn, ckdEpi2021, cockcroftGault } from "./kidney-function";
import { creatinineInMgDl, uacrInMgG, weightInKg } from "./units";

describe("ckdEpi2021", () => {
  // Reference values from the published equation (Inker 2021), as given by the NKF calculator.
  it.each([
    { scr: 1.0, age: 60, sex: "male", egfr: 86 },
    { scr: 0.8, age: 50, sex: "female", egfr: 90 },
    { scr: 2.74, age: 71, sex: "male", egfr: 24 },
    { scr: 1.96, age: 64, sex: "female", egfr: 28 },
    { scr: 0.6, age: 30, sex: "female", egfr: 124 },
  ] as const)("creatinine $scr mg/dL, $sex aged $age: eGFR $egfr", ({ scr, age, sex, egfr }) => {
    expect(Math.round(ckdEpi2021(scr, age, sex)!)).toBe(egfr);
  });

  it("is not used for children or impossible values", () => {
    expect(ckdEpi2021(0.5, 12, "female")).toBeUndefined();
    expect(ckdEpi2021(0, 50, "male")).toBeUndefined();
    expect(ckdEpi2021(-1, 50, "male")).toBeUndefined();
  });
});

describe("cockcroftGault", () => {
  it("uses age, weight and creatinine, and 0.85 for women", () => {
    expect(cockcroftGault(1.7, 58, 95, "male")).toBeCloseTo(63.6, 1);
    expect(cockcroftGault(1.0, 80, 60, "female")).toBeCloseTo(42.5, 1);
  });

  it("needs an adult with a weight", () => {
    expect(cockcroftGault(1.0, 80, 0, "male")).toBeUndefined();
    expect(cockcroftGault(1.0, 17, 60, "male")).toBeUndefined();
  });
});

describe("ageOn", () => {
  it("counts whole years, the day before and on the birthday", () => {
    expect(ageOn("1955-03-14", "2026-03-13T09:00:00Z")).toBe(70);
    expect(ageOn("1955-03-14", "2026-03-14")).toBe(71);
  });

  it("needs a full birth date", () => {
    expect(ageOn("1955", "2026-03-14")).toBeUndefined();
    expect(ageOn(undefined, "2026-03-14")).toBeUndefined();
  });
});

describe("units", () => {
  it("converts creatinine to mg/dL", () => {
    expect(creatinineInMgDl(1.2, "mg/dL")).toBe(1.2);
    expect(creatinineInMgDl(88.42, "umol/L")).toBeCloseTo(1, 5);
    expect(creatinineInMgDl(88.42, "µmol/L")).toBeCloseTo(1, 5);
    expect(creatinineInMgDl(0.08842, "mmol/L")).toBeCloseTo(1, 5);
  });

  it("converts uACR to mg/g, and weight to kg", () => {
    expect(uacrInMgG(3, "mg/mmol")).toBeCloseTo(26.5, 1);
    expect(uacrInMgG(30, "mg/g")).toBe(30);
    expect(weightInKg(180, "[lb_av]")).toBeCloseTo(81.6, 1);
  });

  it("refuses units it does not know, rather than guess", () => {
    expect(creatinineInMgDl(1.2, "mg/L")).toBeUndefined();
    expect(uacrInMgG(3, undefined)).toBeUndefined();
    expect(weightInKg(80, "stone")).toBeUndefined();
  });
});

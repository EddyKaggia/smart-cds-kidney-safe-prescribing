import { ageInYears, displayName, medicalRecordNumber } from "./patient";

describe("displayName", () => {
  it("prefers the official name and puts it together", () => {
    expect(displayName({
      resourceType: "Patient",
      name: [{ use: "nickname", given: ["Danny"] }, { use: "official", prefix: ["Mr."], given: ["Daniel", "Kofi"], family: "Mensah" }],
    })).toBe("Mr. Daniel Kofi Mensah");
  });

  it("uses text when given, and copes with no name", () => {
    expect(displayName({ resourceType: "Patient", name: [{ text: "Grace Owusu" }] })).toBe("Grace Owusu");
    expect(displayName({ resourceType: "Patient" })).toBe("Unnamed patient");
  });
});

describe("ageInYears", () => {
  const today = new Date(2026, 11, 30);
  it.each([
    ["1955-03-14", 71],
    ["1955-12-30", 71], // birthday today
    ["1955-12-31", 70], // birthday tomorrow
  ])("born %s is %i", (born, age) => expect(ageInYears(born, today)).toBe(age));

  it("is unknown for a missing or partial birth date", () => {
    expect(ageInYears(undefined, today)).toBeUndefined();
    expect(ageInYears("1955", today)).toBeUndefined();
  });
});

it("finds the MRN by identifier type, not by position", () => {
  expect(medicalRecordNumber({
    resourceType: "Patient",
    identifier: [
      { system: "urn:oid:2.16.840.1.113883.4.1", value: "999-00-1234" },
      { type: { coding: [{ system: "http://terminology.hl7.org/CodeSystem/v2-0203", code: "MR" }] }, value: "KD100001" },
    ],
  })).toBe("KD100001");
});

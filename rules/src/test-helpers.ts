import type { DatedValue, KidneyFacts, MedicationFact } from "./facts";

/** Facts for a 70-year-old man with nothing recorded; tests add what they need. */
export function facts(overrides: Partial<KidneyFacts> = {}): KidneyFacts {
  return {
    patient: { birthDate: "1956-06-01", sex: "male" },
    egfr: [],
    creatinine: [],
    uacr: [],
    potassium: [],
    weight: [],
    medications: [],
    conditions: [],
    ...overrides,
  };
}

/** A series from [date, value] pairs. */
export function series(...points: [string, number][]): DatedValue[] {
  return points.map(([date, value]) => ({ date, value }));
}

export function medication(id: string, rxnorm: string, name = id): MedicationFact {
  return { id, name, rxnorm: [rxnorm], ingredients: [rxnorm] };
}

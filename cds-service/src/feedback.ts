import type { FeedbackRequest } from "./cds-hooks";

/**
 * Counts what clinicians did with each rule's cards (CDS Hooks feedback), so a noisy rule, one
 * that is mostly overridden, can be found and fixed. Only counts and reason codes are kept: no
 * patient data and no free-text comments, which could contain it. In memory: a deployment would
 * send these counts to its metrics system.
 */
export interface RuleFeedback {
  issued: number;
  accepted: number;
  overridden: number;
  overrideReasons: Record<string, number>;
}

const MAX_TRACKED_CARDS = 10_000;

export class FeedbackLog {
  /** Card uuid → the rules behind it, for cards recently issued. Oldest are forgotten first. */
  private cards = new Map<string, string[]>();
  private rules = new Map<string, RuleFeedback>();

  private ruleEntry(ruleId: string): RuleFeedback {
    let entry = this.rules.get(ruleId);
    if (!entry) this.rules.set(ruleId, (entry = { issued: 0, accepted: 0, overridden: 0, overrideReasons: {} }));
    return entry;
  }

  issued(cardUuid: string, ruleIds: readonly string[]): void {
    this.cards.set(cardUuid, [...ruleIds]);
    if (this.cards.size > MAX_TRACKED_CARDS) this.cards.delete(this.cards.keys().next().value!);
    for (const id of ruleIds) this.ruleEntry(id).issued++;
  }

  /** Records each item; returns how many were for cards this service issued. */
  record(request: FeedbackRequest): number {
    let known = 0;
    for (const item of request.feedback ?? []) {
      const ruleIds = this.cards.get(item.card);
      if (!ruleIds) continue;
      known++;
      for (const id of ruleIds) {
        const entry = this.ruleEntry(id);
        if (item.outcome === "accepted") entry.accepted++;
        if (item.outcome === "overridden") {
          entry.overridden++;
          const reason = item.overrideReason?.reason?.code ?? "none given";
          entry.overrideReasons[reason] = (entry.overrideReasons[reason] ?? 0) + 1;
        }
      }
    }
    return known;
  }

  summary(): Record<string, RuleFeedback> {
    return Object.fromEntries(this.rules);
  }
}

import type { CaseItem } from '../data/types';
import { combineNoisyOr, computeExpectedRecovery } from './combine';
import { DEFAULT_SCORING_CONFIG, type ScoringConfig } from './config';
import {
  buildAddressAbuseLookup,
  evaluateAllSignals,
  type ScoringCaseContext,
} from './signals';

export interface ScoredEntry {
  caseItem: Omit<CaseItem, 'rank'>;
  expectedRecovery: number;
}

export function scoreAndRankCases(
  contexts: ReadonlyArray<ScoringCaseContext>,
  options: {
    exceptionList: ReadonlyArray<string>;
    config?: ScoringConfig;
    nextRandom?: () => number;
  }
): CaseItem[] {
  const config = options.config ?? DEFAULT_SCORING_CONFIG;
  const nextRandom = options.nextRandom ?? Math.random;
  const addressMap = buildAddressAbuseLookup(contexts);

  const scored: ScoredEntry[] = contexts.map((ctx) => {
    const signals = evaluateAllSignals(ctx, addressMap, options.exceptionList, config);
    const score = combineNoisyOr(signals, config);
    const expectedRecovery = computeExpectedRecovery(
      score,
      ctx.refund_value,
      config.reviewCostInr
    );

    const reasons = signals
      .filter((s) => s.strength > 0 && s.reason !== null)
      .sort(
        (a, b) =>
          b.strength * config.weights[b.signal] - a.strength * config.weights[a.signal]
      )
      .map((s) => s.reason as string);

    return {
      expectedRecovery,
      caseItem: {
        case_id: ctx.case_id,
        order_id: ctx.order_id,
        refund_value: ctx.refund_value,
        category: ctx.category,
        score,
        reasons,
        order_ts: ctx.order_ts,
        dispatch_ts: ctx.dispatch_ts,
        delivery_ts: ctx.delivery_ts,
        request_ts: ctx.request_ts,
        dispatch_weight_g: ctx.dispatch_weight_g,
        returned_weight_g: ctx.returned_weight_g,
        items_dispatched: ctx.items_dispatched,
        items_returned: ctx.items_returned,
        delivery_proof: ctx.delivery_proof,
        customer_refunds_90d: ctx.customer_refunds_90d,
        customer_orders_90d: ctx.customer_orders_90d,
        account_age_days: ctx.account_age_days,
        missing_evidence: [...ctx.missing_evidence],
        audit_sample: false,
      },
    };
  });

  // Sort descending by expected recovery, tie-breaking by score descending then case_id
  scored.sort((a, b) => {
    if (b.expectedRecovery !== a.expectedRecovery) {
      return b.expectedRecovery - a.expectedRecovery;
    }
    if (b.caseItem.score !== a.caseItem.score) {
      return b.caseItem.score - a.caseItem.score;
    }
    return a.caseItem.case_id.localeCompare(b.caseItem.case_id);
  });

  // Blind audit sample: pick ~10% of low-scoring cases and splice into random positions
  const lowScoringIndices: number[] = [];
  for (let i = 0; i < scored.length; i++) {
    if (scored[i]!.caseItem.score < config.auditLowScoreThreshold) {
      lowScoringIndices.push(i);
    }
  }

  if (lowScoringIndices.length > 0 && scored.length >= 4) {
    const sampleCount = Math.max(
      1,
      Math.round(lowScoringIndices.length * config.auditSampleFraction)
    );

    // Fisher-Yates partial shuffle on lowScoringIndices
    const pool = [...lowScoringIndices];
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(nextRandom() * (i + 1));
      const tmp = pool[i]!;
      pool[i] = pool[j]!;
      pool[j] = tmp;
    }
    const chosenIds = new Set(pool.slice(0, sampleCount).map((idx) => scored[idx]!.caseItem.case_id));

    const remaining: ScoredEntry[] = [];
    const auditItems: ScoredEntry[] = [];
    for (const entry of scored) {
      if (chosenIds.has(entry.caseItem.case_id)) {
        entry.caseItem.audit_sample = true;
        auditItems.push(entry);
      } else {
        remaining.push(entry);
      }
    }

    // Splice audit items into random positions (excluding rank 1 if queue is large? Spec says random positions)
    for (const auditEntry of auditItems) {
      const insertAt = Math.floor(nextRandom() * (remaining.length + 1));
      remaining.splice(insertAt, 0, auditEntry);
    }

    return remaining.map((entry, idx) => ({
      rank: idx + 1,
      ...entry.caseItem,
    }));
  }

  return scored.map((entry, idx) => ({
    rank: idx + 1,
    ...entry.caseItem,
  }));
}


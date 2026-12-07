import { DEFAULT_SCORING_CONFIG, type ScoringConfig } from './config';
import type { SignalResult } from './signals';

/**
 * Combines fired signal strengths using noisy-OR:
 * P = 1 - Π(1 - w_i * s_i), bounded strictly to [0, 1].
 */
export function combineNoisyOr(
  signals: ReadonlyArray<SignalResult>,
  config: ScoringConfig = DEFAULT_SCORING_CONFIG
): number {
  let complement = 1;
  for (const item of signals) {
    const w = Math.max(0, Math.min(1, config.weights[item.signal] ?? 0));
    const s = Math.max(0, Math.min(1, item.strength));
    complement *= 1 - w * s;
  }
  const p = 1 - complement;
  if (!Number.isFinite(p) || p <= 0) return 0;
  if (p >= 1) return 1;
  return Math.round(p * 10000) / 10000;
}

export function computeExpectedRecovery(
  score: number,
  refundValueInr: number,
  reviewCostInr: number = DEFAULT_SCORING_CONFIG.reviewCostInr
): number {
  return score * refundValueInr - reviewCostInr;
}


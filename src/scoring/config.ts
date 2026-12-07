import type { Category } from '../data/types';

export type SignalName =
  | 'shared_address'
  | 'many_addresses'
  | 'rapid_claim'
  | 'short_weight'
  | 'refund_rate_vs_peers';

export interface ScoringConfig {
  weights: Record<SignalName, number>;
  reviewCostInr: number;
  auditSampleFraction: number;
  auditLowScoreThreshold: number;
  weightToleranceRatio: number;
  weightToleranceMinGrams: number;
  rapidClaimMaxHours: number;
  manyAddressesThreshold: number;
  sharedAddressMinAccounts: number;
  categoryBaselines: Record<Category, number>;
}

export const DEFAULT_SCORING_CONFIG: ScoringConfig = {
  weights: {
    shared_address: 0.78,
    many_addresses: 0.58,
    rapid_claim: 0.48,
    short_weight: 0.88,
    refund_rate_vs_peers: 0.52,
  },
  reviewCostInr: 40,
  auditSampleFraction: 0.1,
  auditLowScoreThreshold: 0.25,
  weightToleranceRatio: 0.12,
  weightToleranceMinGrams: 50,
  rapidClaimMaxHours: 12,
  manyAddressesThreshold: 4,
  sharedAddressMinAccounts: 2,
  categoryBaselines: {
    footwear: 0.28,
    apparel: 0.26,
    home: 0.12,
    beauty: 0.11,
    electronics: 0.1,
    books: 0.05,
  },
};


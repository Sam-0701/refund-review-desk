import type { Category } from '../data/types';
import { DEFAULT_SCORING_CONFIG, type ScoringConfig, type SignalName } from './config';
import { isAddressOnExceptionList, normalizeAddress } from './exceptionList';

export interface SignalResult {
  signal: SignalName;
  strength: number; // 0 to 1
  reason: string | null;
}

export interface ScoringCaseContext {
  case_id: string;
  order_id: string;
  refund_value: number;
  category: Category;
  order_ts: string;
  dispatch_ts: string;
  delivery_ts: string;
  request_ts: string;
  dispatch_weight_g: number;
  returned_weight_g: number;
  items_dispatched: number;
  items_returned: number;
  delivery_proof: 'photo' | 'otp' | 'none';
  customer_refunds_90d: number;
  customer_orders_90d: number;
  account_age_days: number;
  missing_evidence: string[];
  // Internal pipeline fields (never written to the encrypted reviewer file)
  account_id: string;
  delivery_address: string;
  account_distinct_addresses_90d: number;
  address_prior_empty_return_accounts: number;
}

function clamp01(value: number): number {
  if (!Number.isFinite(value) || value <= 0) return 0;
  if (value >= 1) return 1;
  return value;
}

export function buildAddressAbuseLookup(
  cases: ReadonlyArray<ScoringCaseContext>
): Map<string, Set<string>> {
  const map = new Map<string, Set<string>>();
  for (const c of cases) {
    const norm = normalizeAddress(c.delivery_address);
    if (!norm) continue;
    const set = map.get(norm) ?? new Set<string>();
    set.add(c.account_id);
    map.set(norm, set);
  }
  return map;
}

export function evaluateSharedAddress(
  c: ScoringCaseContext,
  addressAccountMap: Map<string, Set<string>>,
  exceptionList: ReadonlyArray<string>,
  config: ScoringConfig = DEFAULT_SCORING_CONFIG
): SignalResult {
  if (isAddressOnExceptionList(c.delivery_address, exceptionList)) {
    return { signal: 'shared_address', strength: 0, reason: null };
  }

  const norm = normalizeAddress(c.delivery_address);
  const accountsInBatch = norm ? addressAccountMap.get(norm)?.size ?? 1 : 1;
  const otherAccountsWithFindings =
    c.address_prior_empty_return_accounts + Math.max(0, accountsInBatch - 1);

  if (otherAccountsWithFindings + 1 < config.sharedAddressMinAccounts || otherAccountsWithFindings < 1) {
    return { signal: 'shared_address', strength: 0, reason: null };
  }

  // Scale: 1 other account -> 0.55, 2 -> 0.78, 3+ -> 0.95-1.0
  const strength = clamp01(0.35 + otherAccountsWithFindings * 0.22);
  const plural = otherAccountsWithFindings === 1 ? 'account' : 'accounts';
  return {
    signal: 'shared_address',
    strength,
    reason: `Delivery address shared with ${otherAccountsWithFindings} other ${plural} that had empty-return findings in the last 90 days.`,
  };
}

export function evaluateManyAddresses(
  c: ScoringCaseContext,
  config: ScoringConfig = DEFAULT_SCORING_CONFIG
): SignalResult {
  const count = c.account_distinct_addresses_90d;
  if (count < config.manyAddressesThreshold) {
    return { signal: 'many_addresses', strength: 0, reason: null };
  }
  const extra = count - config.manyAddressesThreshold;
  const strength = clamp01(0.45 + extra * 0.14);
  return {
    signal: 'many_addresses',
    strength,
    reason: `Account used ${count} distinct delivery addresses in the last 90 days.`,
  };
}

export function evaluateRapidClaim(
  deliveryTs: string,
  requestTs: string,
  config: ScoringConfig = DEFAULT_SCORING_CONFIG
): SignalResult {
  const deliveryMs = Date.parse(deliveryTs);
  const requestMs = Date.parse(requestTs);
  if (Number.isNaN(deliveryMs) || Number.isNaN(requestMs)) {
    return { signal: 'rapid_claim', strength: 0, reason: null };
  }

  const hours = (requestMs - deliveryMs) / (1000 * 60 * 60);
  if (hours < 0 || hours > config.rapidClaimMaxHours) {
    return { signal: 'rapid_claim', strength: 0, reason: null };
  }

  const strength = clamp01(1 - hours / (config.rapidClaimMaxHours + 1));
  const rounded = Math.max(0.1, Math.round(hours * 10) / 10);
  return {
    signal: 'rapid_claim',
    strength,
    reason: `Refund requested ${rounded} hours after delivery.`,
  };
}

export function evaluateShortWeight(
  c: ScoringCaseContext,
  config: ScoringConfig = DEFAULT_SCORING_CONFIG
): SignalResult {
  const { dispatch_weight_g, returned_weight_g, items_dispatched, items_returned } = c;
  const missingItems = items_returned < items_dispatched;
  const deficitG = dispatch_weight_g - returned_weight_g;
  const toleranceG = Math.max(
    dispatch_weight_g * config.weightToleranceRatio,
    config.weightToleranceMinGrams
  );

  if (!missingItems && deficitG <= toleranceG) {
    return { signal: 'short_weight', strength: 0, reason: null };
  }

  const lossRatio = dispatch_weight_g > 0 ? clamp01(deficitG / dispatch_weight_g) : 0;
  let strength = lossRatio;
  if (missingItems) {
    const itemLoss =
      items_dispatched > 0 ? (items_dispatched - items_returned) / items_dispatched : 0.5;
    strength = clamp01(Math.max(lossRatio, 0.72 + itemLoss * 0.28));
  } else {
    // Subtract tolerance band so borderline weight differences stay moderate
    strength = clamp01((lossRatio - config.weightToleranceRatio * 0.5) / 0.8);
  }

  const pctShort = Math.round(lossRatio * 100);
  const reason = missingItems
    ? `Only ${items_returned} of ${items_dispatched} dispatched items returned (${returned_weight_g} g vs ${dispatch_weight_g} g dispatched).`
    : `Returned parcel weighs ${returned_weight_g} g vs ${dispatch_weight_g} g dispatched (${pctShort}% short).`;

  return {
    signal: 'short_weight',
    strength,
    reason,
  };
}

export function evaluateRefundRateVsPeers(
  c: ScoringCaseContext,
  config: ScoringConfig = DEFAULT_SCORING_CONFIG
): SignalResult {
  const { category, customer_refunds_90d, customer_orders_90d } = c;
  if (customer_orders_90d < 3 || customer_refunds_90d < 2) {
    return { signal: 'refund_rate_vs_peers', strength: 0, reason: null };
  }

  const baseline = config.categoryBaselines[category] ?? 0.12;
  const accountRate = Math.min(1, customer_refunds_90d / customer_orders_90d);
  const ratio = accountRate / baseline;

  if (ratio < 2.0) {
    return { signal: 'refund_rate_vs_peers', strength: 0, reason: null };
  }

  const strength = clamp01((ratio - 1.5) / 5.5);
  const accountPct = Math.round(accountRate * 100);
  const basePct = Math.round(baseline * 100);
  const ratioRounded = Math.round(ratio * 10) / 10;

  return {
    signal: 'refund_rate_vs_peers',
    strength,
    reason: `Account 90-day refund rate (${accountPct}%) is ${ratioRounded}x the ${category} peer baseline (${basePct}%).`,
  };
}

export function evaluateAllSignals(
  c: ScoringCaseContext,
  addressAccountMap: Map<string, Set<string>>,
  exceptionList: ReadonlyArray<string>,
  config: ScoringConfig = DEFAULT_SCORING_CONFIG
): SignalResult[] {
  return [
    evaluateSharedAddress(c, addressAccountMap, exceptionList, config),
    evaluateManyAddresses(c, config),
    evaluateRapidClaim(c.delivery_ts, c.request_ts, config),
    evaluateShortWeight(c, config),
    evaluateRefundRateVsPeers(c, config),
  ];
}


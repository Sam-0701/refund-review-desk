import { describe, expect, it } from 'vitest';
import { generateSyntheticDay, validateInputCasesFile } from '../src/data';
import {
  DEFAULT_EXCEPTION_ADDRESSES,
  DEFAULT_SCORING_CONFIG,
  buildAddressAbuseLookup,
  combineNoisyOr,
  evaluateAllSignals,
  evaluateManyAddresses,
  evaluateRapidClaim,
  evaluateRefundRateVsPeers,
  evaluateSharedAddress,
  evaluateShortWeight,
  scoreAndRankCases,
  type ScoringCaseContext,
} from '../src/scoring';

function makeCleanContext(overrides: Partial<ScoringCaseContext> = {}): ScoringCaseContext {
  return {
    case_id: 'CASE-CLEAN-1',
    order_id: 'ORD-100001',
    refund_value: 1500,
    category: 'apparel',
    order_ts: '2026-12-01T10:00:00.000Z',
    dispatch_ts: '2026-12-02T10:00:00.000Z',
    delivery_ts: '2026-12-04T10:00:00.000Z',
    request_ts: '2026-12-06T14:00:00.000Z', // 52 hours later
    dispatch_weight_g: 600,
    returned_weight_g: 585,
    items_dispatched: 1,
    items_returned: 1,
    delivery_proof: 'photo',
    customer_refunds_90d: 1,
    customer_orders_90d: 8,
    account_age_days: 400,
    missing_evidence: [],
    account_id: 'ACC-CLEAN-1',
    delivery_address: '10, MG Road, Bengaluru',
    account_distinct_addresses_90d: 1,
    address_prior_empty_return_accounts: 0,
    ...overrides,
  };
}

describe('scoring signals', () => {
  it('shared_address fires when multiple accounts share an address and skips exception list', () => {
    const flagged = makeCleanContext({
      delivery_address: '42B Rose Lane, Indiranagar, Bengaluru',
      address_prior_empty_return_accounts: 2,
    });
    const hostel = makeCleanContext({
      delivery_address: 'Flat 12, Nilgiri Hostel, IIT Campus, Hauz Khas, New Delhi',
      address_prior_empty_return_accounts: 3,
    });

    const map = buildAddressAbuseLookup([flagged, hostel]);
    const resFlagged = evaluateSharedAddress(flagged, map, DEFAULT_EXCEPTION_ADDRESSES);
    const resHostel = evaluateSharedAddress(hostel, map, DEFAULT_EXCEPTION_ADDRESSES);

    expect(resFlagged.strength).toBeGreaterThan(0.5);
    expect(resFlagged.reason).toContain('shared with 2 other accounts');
    expect(resHostel.strength).toBe(0);
    expect(resHostel.reason).toBeNull();
  });

  it('many_addresses fires on >=4 addresses and stays 0 on clean case', () => {
    const clean = makeCleanContext();
    const hopper = makeCleanContext({ account_distinct_addresses_90d: 7 });

    expect(evaluateManyAddresses(clean).strength).toBe(0);
    const res = evaluateManyAddresses(hopper);
    expect(res.strength).toBeGreaterThan(0.5);
    expect(res.reason).toContain('7 distinct delivery addresses');
  });

  it('rapid_claim fires within 12 hours and scales faster claims higher', () => {
    const clean = makeCleanContext();
    const fast = makeCleanContext({
      delivery_ts: '2026-12-08T08:00:00.000Z',
      request_ts: '2026-12-08T09:30:00.000Z', // 1.5h
    });
    const moderate = makeCleanContext({
      delivery_ts: '2026-12-08T02:00:00.000Z',
      request_ts: '2026-12-08T10:00:00.000Z', // 8h
    });

    expect(evaluateRapidClaim(clean.delivery_ts, clean.request_ts).strength).toBe(0);
    const fastRes = evaluateRapidClaim(fast.delivery_ts, fast.request_ts);
    const modRes = evaluateRapidClaim(moderate.delivery_ts, moderate.request_ts);
    expect(fastRes.strength).toBeGreaterThan(modRes.strength);
    expect(fastRes.reason).toContain('1.5 hours');
  });

  it('short_weight respects tolerance band and flags short weight or missing items', () => {
    const clean = makeCleanContext({ dispatch_weight_g: 1000, returned_weight_g: 940 });
    const shortWeight = makeCleanContext({ dispatch_weight_g: 1000, returned_weight_g: 250 });
    const missingItem = makeCleanContext({
      dispatch_weight_g: 1000,
      returned_weight_g: 500,
      items_dispatched: 2,
      items_returned: 1,
    });

    expect(evaluateShortWeight(clean).strength).toBe(0);
    expect(evaluateShortWeight(shortWeight).strength).toBeGreaterThan(0.6);
    expect(evaluateShortWeight(missingItem).reason).toContain('Only 1 of 2 dispatched items');
  });

  it('refund_rate_vs_peers accounts for category peer baseline', () => {
    // Footwear baseline is 28%; 3/10 (30%) should NOT fire
    const honestFootwear = makeCleanContext({
      category: 'footwear',
      customer_refunds_90d: 3,
      customer_orders_90d: 10,
    });
    // Books baseline is 5%; 5/10 (50%) = 10x peer baseline -> fires strongly
    const abusiveBooks = makeCleanContext({
      category: 'books',
      customer_refunds_90d: 5,
      customer_orders_90d: 10,
    });

    expect(evaluateRefundRateVsPeers(honestFootwear).strength).toBe(0);
    const res = evaluateRefundRateVsPeers(abusiveBooks);
    expect(res.strength).toBeGreaterThan(0.8);
    expect(res.reason).toContain('books peer baseline');
  });

  it('noisy-OR stays bounded in [0, 1] even when all signals max out', () => {
    const extreme = makeCleanContext({
      delivery_address: '42B Rose Lane, Indiranagar',
      address_prior_empty_return_accounts: 5,
      account_distinct_addresses_90d: 12,
      delivery_ts: '2026-12-08T08:00:00.000Z',
      request_ts: '2026-12-08T08:30:00.000Z',
      dispatch_weight_g: 1500,
      returned_weight_g: 0,
      items_dispatched: 3,
      items_returned: 0,
      category: 'books',
      customer_refunds_90d: 9,
      customer_orders_90d: 10,
    });
    const map = buildAddressAbuseLookup([extreme]);
    const signals = evaluateAllSignals(extreme, map, DEFAULT_EXCEPTION_ADDRESSES);
    const p = combineNoisyOr(signals, DEFAULT_SCORING_CONFIG);

    expect(p).toBeGreaterThan(0.95);
    expect(p).toBeLessThanOrEqual(1);
  });

  it('ranks by expected recovery and keeps negative expected recovery cases at the bottom', () => {
    const lowValueClean = makeCleanContext({ case_id: 'C-LOW', refund_value: 200 });
    const highValueAbuse = makeCleanContext({
      case_id: 'C-HIGH',
      refund_value: 5000,
      dispatch_weight_g: 1000,
      returned_weight_g: 100,
    });
    const mediumAbuse = makeCleanContext({
      case_id: 'C-MED',
      refund_value: 1000,
      dispatch_weight_g: 1000,
      returned_weight_g: 200,
    });

    const ranked = scoreAndRankCases([lowValueClean, mediumAbuse, highValueAbuse], {
      exceptionList: DEFAULT_EXCEPTION_ADDRESSES,
      nextRandom: () => 0.5,
    });

    expect(ranked).toHaveLength(3);
    expect(ranked.map((c) => c.case_id)).toEqual(['C-HIGH', 'C-MED', 'C-LOW']);
    expect(ranked[2]!.score * ranked[2]!.refund_value - 40).toBeLessThan(0);
  });
});

describe('synthetic data generator and ranking quality', () => {
  it('places at least 70% injected abuse in top 10 with a fixed seed and emits valid schema', () => {
    const batch = generateSyntheticDay({
      count: 40,
      seed: 20261208,
      fileDate: '2026-12-08',
      reviewerId: 'R-014',
    });

    expect(batch.payload.cases).toHaveLength(40);
    expect(batch.summary.top10InjectedAbuseCount).toBeGreaterThanOrEqual(7);
    expect(batch.summary.auditSampleCount).toBeGreaterThanOrEqual(1);

    const validation = validateInputCasesFile(batch.payload);
    expect(validation.valid).toBe(true);

    // Ensure no internal PII or ground truth leaks into the encrypted payload
    const serialized = JSON.stringify(batch.payload);
    expect(serialized).not.toContain('is_injected_abuse');
    expect(serialized).not.toContain('delivery_address');
    expect(serialized).not.toContain('Rose Lane');
    expect(serialized).not.toContain('Nilgiri Hostel');
  });
});


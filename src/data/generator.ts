import { generatePassphrase } from '../crypto';
import {
  DEFAULT_EXCEPTION_ADDRESSES,
  DEFAULT_SCORING_CONFIG,
  scoreAndRankCases,
  type ScoringCaseContext,
  type ScoringConfig,
} from '../scoring';
import { getTodayIst } from './dateGate';
import type { Category, DeliveryProof, InputCasesFile } from './types';

export function createSeededRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function randInt(rng: () => number, min: number, max: number): number {
  return Math.floor(rng() * (max - min + 1)) + min;
}

function pick<T>(rng: () => number, items: ReadonlyArray<T>): T {
  return items[Math.floor(rng() * items.length)]!;
}

const CATEGORIES: ReadonlyArray<Category> = [
  'footwear',
  'apparel',
  'electronics',
  'books',
  'home',
  'beauty',
];

const CATEGORY_PRICE_RANGES: Record<Category, [number, number]> = {
  footwear: [1200, 4800],
  apparel: [800, 3500],
  electronics: [1800, 12500],
  books: [350, 1400],
  home: [900, 5200],
  beauty: [500, 2800],
};

const CATEGORY_WEIGHT_RANGES: Record<Category, [number, number]> = {
  footwear: [650, 1450],
  apparel: [300, 950],
  electronics: [450, 2600],
  books: [350, 1600],
  home: [800, 3200],
  beauty: [220, 750],
};

const ABUSE_RING_ADDRESSES = [
  '42B, Rose Lane, Indiranagar, Bengaluru',
  '19, Sector 14 Market Rd, Gurugram',
];

const CLEAN_ADDRESSES = [
  '12, Park Street, Ballygunge, Kolkata',
  '84, Model Town Phase 2, Ludhiana',
  '7, Boat Club Road, RA Puram, Chennai',
  '31, Koregaon Park Lane 4, Pune',
  '55, Jubilee Hills Road 10, Hyderabad',
  '108, Satellite Cross Road, Ahmedabad',
  '23, Civil Lines, Jaipur',
  '64, Marine Drive, Kochi',
];

export interface SyntheticGenerationOptions {
  count?: number;
  seed?: number;
  fileDate?: string;
  reviewerId?: string;
  exceptionList?: ReadonlyArray<string>;
  config?: ScoringConfig;
}

export interface InternalCaseTruth {
  case_id: string;
  is_injected_abuse: boolean;
  pattern: string;
}

export interface GeneratedBatch {
  payload: InputCasesFile;
  inputPassphrase: string;
  outputPassphrase: string;
  internalTruth: InternalCaseTruth[];
  summary: {
    totalCases: number;
    injectedAbuseCount: number;
    flaggedCount: number;
    auditSampleCount: number;
    top10InjectedAbuseCount: number;
  };
}

function buildTimestamps(
  anchorDateStr: string,
  hoursDeliveryToRequest: number,
  rng: () => number
) {
  // Anchor request_ts on fileDate (IST) between 06:00 and 16:00 IST
  const [y, m, d] = anchorDateStr.split('-').map(Number);
  const reqHourIst = randInt(rng, 6, 16);
  const reqMinIst = randInt(rng, 0, 59);
  // IST is UTC+5:30 -> subtract 5h30m for UTC
  const reqUtcMs =
    Date.UTC(y!, m! - 1, d!, reqHourIst, reqMinIst) - (5 * 60 + 30) * 60 * 1000;
  const deliveryMs = reqUtcMs - Math.round(hoursDeliveryToRequest * 60 * 60 * 1000);
  const dispatchMs = deliveryMs - randInt(rng, 24, 72) * 60 * 60 * 1000;
  const orderMs = dispatchMs - randInt(rng, 4, 24) * 60 * 60 * 1000;

  return {
    order_ts: new Date(orderMs).toISOString(),
    dispatch_ts: new Date(dispatchMs).toISOString(),
    delivery_ts: new Date(deliveryMs).toISOString(),
    request_ts: new Date(reqUtcMs).toISOString(),
  };
}

export function generateSyntheticDay(
  options: SyntheticGenerationOptions = {}
): GeneratedBatch {
  const count = Math.max(10, Math.min(200, options.count ?? 40));
  const seed = options.seed ?? 20261208;
  const fileDate = options.fileDate ?? getTodayIst();
  const reviewerId = (options.reviewerId ?? 'R-014').trim() || 'R-014';
  const exceptionList = options.exceptionList ?? DEFAULT_EXCEPTION_ADDRESSES;
  const config = options.config ?? DEFAULT_SCORING_CONFIG;

  const rng = createSeededRng(seed);
  const contexts: ScoringCaseContext[] = [];
  const truthMap = new Map<string, InternalCaseTruth>();

  const abuseCount = Math.max(3, Math.round(count * 0.3));
  const lookalikeCount = Math.max(3, Math.round(count * 0.1));

  for (let i = 0; i < count; i++) {
    const seq = String(i + 1).padStart(3, '0');
    const caseId = `CASE-${fileDate.replace(/-/g, '')}-${seq}`;
    const orderId = `ORD-${randInt(rng, 100000, 999999)}`;

    let category = pick(rng, CATEGORIES);
    let [minP, maxP] = CATEGORY_PRICE_RANGES[category];
    let [minW, maxW] = CATEGORY_WEIGHT_RANGES[category];
    let refundValue = randInt(rng, minP, maxP);
    let dispatchWeight = randInt(rng, minW, maxW);
    let returnedWeight = Math.max(
      100,
      Math.round(dispatchWeight * (0.94 + rng() * 0.08))
    );
    let itemsDispatched = randInt(rng, 1, 2);
    let itemsReturned = itemsDispatched;
    let hoursGap = randInt(rng, 24, 120) + rng();
    let deliveryProof: DeliveryProof = rng() < 0.65 ? 'photo' : 'otp';
    let missingEvidence: string[] = [];
    let accountId = `ACC-${randInt(rng, 1000, 9999)}`;
    let deliveryAddress = `${randInt(rng, 1, 90)}, ${pick(rng, CLEAN_ADDRESSES)}`;
    let distinctAddresses = randInt(rng, 1, 2);
    let priorEmptyReturnAccounts = 0;
    let accountAgeDays = randInt(rng, 120, 1200);
    let orders90d = randInt(rng, 4, 16);
    const baseline = config.categoryBaselines[category];
    let refunds90d = Math.min(orders90d, Math.max(0, Math.round(orders90d * baseline * 0.8)));

    let isAbuse = false;
    let pattern = 'clean_baseline';

    if (i < abuseCount) {
      isAbuse = true;
      const patternKind = i % 4;

      if (patternKind === 0) {
        // Shared address + short weight / empty return ring
        pattern = 'abuse_shared_address_ring';
        category = pick(rng, ['electronics', 'home', 'footwear']);
        [minP, maxP] = CATEGORY_PRICE_RANGES[category];
        [minW, maxW] = CATEGORY_WEIGHT_RANGES[category];
        refundValue = randInt(rng, Math.round((minP + maxP) * 0.55), maxP);
        dispatchWeight = randInt(rng, minW, maxW);
        returnedWeight = Math.round(dispatchWeight * (0.1 + rng() * 0.25));
        deliveryAddress = ABUSE_RING_ADDRESSES[i % ABUSE_RING_ADDRESSES.length]!;
        priorEmptyReturnAccounts = randInt(rng, 2, 3);
        hoursGap = 1.2 + rng() * 2.5;
        accountAgeDays = randInt(rng, 18, 90);
      } else if (patternKind === 1) {
        // Short weight 10-40% + missing item
        pattern = 'abuse_short_weight';
        category = pick(rng, ['electronics', 'footwear', 'home']);
        [minP, maxP] = CATEGORY_PRICE_RANGES[category];
        [minW, maxW] = CATEGORY_WEIGHT_RANGES[category];
        refundValue = randInt(rng, Math.round((minP + maxP) * 0.6), maxP);
        dispatchWeight = randInt(rng, minW, maxW);
        returnedWeight = Math.round(dispatchWeight * (0.12 + rng() * 0.28));
        itemsDispatched = 2;
        itemsReturned = 1;
        hoursGap = 1.0 + rng() * 2.0;
      } else if (patternKind === 2) {
        // Account cycling through many addresses + rapid claim
        pattern = 'abuse_many_addresses_rapid';
        category = pick(rng, ['electronics', 'apparel', 'beauty']);
        [minP, maxP] = CATEGORY_PRICE_RANGES[category];
        refundValue = randInt(rng, Math.round((minP + maxP) * 0.5), maxP);
        distinctAddresses = randInt(rng, 6, 9);
        hoursGap = 1.1 + rng() * 1.8;
        orders90d = randInt(rng, 7, 14);
        refunds90d = Math.round(orders90d * 0.65);
      } else {
        // High refund rate vs category peer baseline + rapid claim + short weight
        pattern = 'abuse_peer_outlier_rapid';
        category = pick(rng, ['books', 'electronics', 'beauty']);
        [minP, maxP] = CATEGORY_PRICE_RANGES[category];
        [minW, maxW] = CATEGORY_WEIGHT_RANGES[category];
        refundValue = randInt(rng, Math.round((minP + maxP) * 0.5), maxP);
        dispatchWeight = randInt(rng, minW, maxW);
        returnedWeight = Math.round(dispatchWeight * (0.25 + rng() * 0.15));
        orders90d = randInt(rng, 6, 12);
        refunds90d = Math.max(4, Math.round(orders90d * 0.65));
        hoursGap = 1.3 + rng() * 1.7;
      }
    } else if (i < abuseCount + lookalikeCount) {
      const lookKind = (i - abuseCount) % 3;
      if (lookKind === 0) {
        // Legitimate look-alike: hostel address on exception list
        pattern = 'lookalike_hostel_exception';
        deliveryAddress =
          exceptionList[0] ?? 'Nilgiri Hostel, IIT Campus, Hauz Khas, New Delhi';
        priorEmptyReturnAccounts = 2; // Would trigger if not on exception list
        hoursGap = 36 + rng() * 48;
      } else if (lookKind === 1) {
        // Legitimate look-alike: honest high-return footwear buyer within peer baseline
        pattern = 'lookalike_honest_footwear';
        category = 'footwear';
        orders90d = 10;
        refunds90d = 3; // 30% vs 28% footwear baseline -> ratio ~1.07x (below 2x)
        hoursGap = 30 + rng() * 36;
      } else {
        // Legitimate look-alike: courier error with missing delivery proof
        pattern = 'lookalike_missing_proof';
        deliveryProof = 'none';
        missingEvidence = ['No delivery proof on file', 'Courier weight scan missing at hub'];
        hoursGap = 40 + rng() * 48;
      }
    }

    if (deliveryProof === 'none' && missingEvidence.length === 0) {
      missingEvidence = ['No delivery proof on file'];
    }

    const ts = buildTimestamps(fileDate, hoursGap, rng);
    contexts.push({
      case_id: caseId,
      order_id: orderId,
      refund_value: refundValue,
      category,
      ...ts,
      dispatch_weight_g: dispatchWeight,
      returned_weight_g: returnedWeight,
      items_dispatched: itemsDispatched,
      items_returned: itemsReturned,
      delivery_proof: deliveryProof,
      customer_refunds_90d: refunds90d,
      customer_orders_90d: orders90d,
      account_age_days: accountAgeDays,
      missing_evidence: missingEvidence,
      account_id: accountId,
      delivery_address: deliveryAddress,
      account_distinct_addresses_90d: distinctAddresses,
      address_prior_empty_return_accounts: priorEmptyReturnAccounts,
    });

    truthMap.set(caseId, {
      case_id: caseId,
      is_injected_abuse: isAbuse,
      pattern,
    });
  }

  const rankedCases = scoreAndRankCases(contexts, {
    exceptionList,
    config,
    nextRandom: rng,
  });

  const inputPassphrase = generatePassphrase();
  const outputPassphrase = generatePassphrase();
  const fileId = `BATCH-${fileDate.replace(/-/g, '')}-${String(seed).slice(-4)}`;

  const payload: InputCasesFile = {
    meta: {
      file_id: fileId,
      file_date: fileDate,
      reviewer_id: reviewerId,
      row_count: rankedCases.length,
      output_passphrase: outputPassphrase,
      issued_at: new Date().toISOString(),
    },
    cases: rankedCases,
  };

  const internalTruth = rankedCases.map((c) => truthMap.get(c.case_id)!);
  const top10InjectedAbuseCount = rankedCases
    .slice(0, 10)
    .filter((c) => truthMap.get(c.case_id)?.is_injected_abuse).length;

  return {
    payload,
    inputPassphrase,
    outputPassphrase,
    internalTruth,
    summary: {
      totalCases: rankedCases.length,
      injectedAbuseCount: internalTruth.filter((t) => t.is_injected_abuse).length,
      flaggedCount: rankedCases.filter((c) => c.reasons.length > 0).length,
      auditSampleCount: rankedCases.filter((c) => c.audit_sample).length,
      top10InjectedAbuseCount,
    },
  };
}


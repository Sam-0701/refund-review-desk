import type {
  CaseItem,
  Category,
  DeliveryProof,
  InputCasesFile,
  OutputResultsFile,
  OutputRow,
  ReviewStatus,
} from './types';

const VALID_CATEGORIES = new Set<Category>([
  'footwear',
  'apparel',
  'electronics',
  'books',
  'home',
  'beauty',
]);

const VALID_PROOFS = new Set<DeliveryProof>(['photo', 'otp', 'none']);

const VALID_STATUSES = new Set<ReviewStatus>([
  'approved',
  'denied',
  'needs_info',
  'pending',
]);

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function isNonEmptyString(v: unknown): v is string {
  return typeof v === 'string' && v.trim().length > 0;
}

function isStringArray(v: unknown): v is string[] {
  return Array.isArray(v) && v.every((item) => typeof item === 'string');
}

function isValidIso(v: unknown): v is string {
  return typeof v === 'string' && !Number.isNaN(Date.parse(v));
}

function isFiniteNonNeg(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v) && v >= 0;
}

function isNonNegInt(v: unknown): v is number {
  return typeof v === 'number' && Number.isInteger(v) && v >= 0;
}

export function validateCaseItem(raw: unknown, idx: number): string | null {
  if (!raw || typeof raw !== 'object') {
    return `Row ${idx + 1} is not a valid object.`;
  }
  const c = raw as Partial<CaseItem>;
  if (!isNonNegInt(c.rank) || c.rank < 1) return `Row ${idx + 1}: invalid rank.`;
  if (!isNonEmptyString(c.case_id)) return `Row ${idx + 1}: missing case_id.`;
  if (!isNonEmptyString(c.order_id)) return `Row ${idx + 1}: missing order_id.`;
  if (!isFiniteNonNeg(c.refund_value)) return `Row ${idx + 1}: invalid refund_value.`;
  if (!c.category || !VALID_CATEGORIES.has(c.category)) {
    return `Row ${idx + 1}: invalid category.`;
  }
  if (typeof c.score !== 'number' || !Number.isFinite(c.score) || c.score < 0 || c.score > 1) {
    return `Row ${idx + 1}: invalid score.`;
  }
  if (!isStringArray(c.reasons)) return `Row ${idx + 1}: reasons must be an array of strings.`;
  if (
    !isValidIso(c.order_ts) ||
    !isValidIso(c.dispatch_ts) ||
    !isValidIso(c.delivery_ts) ||
    !isValidIso(c.request_ts)
  ) {
    return `Row ${idx + 1}: invalid timeline timestamp.`;
  }
  if (!isFiniteNonNeg(c.dispatch_weight_g) || !isFiniteNonNeg(c.returned_weight_g)) {
    return `Row ${idx + 1}: invalid weight.`;
  }
  if (!isNonNegInt(c.items_dispatched) || !isNonNegInt(c.items_returned)) {
    return `Row ${idx + 1}: invalid item counts.`;
  }
  if (!c.delivery_proof || !VALID_PROOFS.has(c.delivery_proof)) {
    return `Row ${idx + 1}: invalid delivery_proof.`;
  }
  if (
    !isNonNegInt(c.customer_refunds_90d) ||
    !isNonNegInt(c.customer_orders_90d) ||
    !isNonNegInt(c.account_age_days)
  ) {
    return `Row ${idx + 1}: invalid customer history counters.`;
  }
  if (!isStringArray(c.missing_evidence)) {
    return `Row ${idx + 1}: missing_evidence must be an array of strings.`;
  }
  if (typeof c.audit_sample !== 'boolean') {
    return `Row ${idx + 1}: audit_sample must be a boolean.`;
  }
  return null;
}

export function validateInputCasesFile(raw: unknown): {
  valid: boolean;
  error?: string;
  data?: InputCasesFile;
} {
  if (!raw || typeof raw !== 'object') {
    return { valid: false, error: 'Decrypted file structure is invalid.' };
  }
  const file = raw as Partial<InputCasesFile>;
  if (!file.meta || typeof file.meta !== 'object') {
    return { valid: false, error: 'Missing file metadata.' };
  }
  const { meta, cases } = file;
  if (!isNonEmptyString(meta.file_id)) {
    return { valid: false, error: 'Missing file_id in metadata.' };
  }
  if (typeof meta.file_date !== 'string' || !DATE_RE.test(meta.file_date)) {
    return { valid: false, error: 'Invalid file_date in metadata.' };
  }
  if (!isNonEmptyString(meta.reviewer_id)) {
    return { valid: false, error: 'Missing reviewer_id in metadata.' };
  }
  if (!isNonNegInt(meta.row_count) || meta.row_count < 1) {
    return { valid: false, error: 'Invalid row_count in metadata.' };
  }
  if (!isNonEmptyString(meta.output_passphrase)) {
    return { valid: false, error: 'Missing output passphrase in metadata.' };
  }
  if (!isValidIso(meta.issued_at)) {
    return { valid: false, error: 'Invalid issued_at timestamp in metadata.' };
  }
  if (!Array.isArray(cases)) {
    return { valid: false, error: 'Missing cases array.' };
  }
  if (cases.length !== meta.row_count) {
    return {
      valid: false,
      error: `Row count mismatch: metadata declares ${meta.row_count} cases, found ${cases.length}.`,
    };
  }

  const seenIds = new Set<string>();
  for (let i = 0; i < cases.length; i++) {
    const err = validateCaseItem(cases[i], i);
    if (err) {
      return { valid: false, error: err };
    }
    const id = (cases[i] as CaseItem).case_id;
    if (seenIds.has(id)) {
      return { valid: false, error: `Duplicate case_id found: ${id}.` };
    }
    seenIds.add(id);
  }

  return { valid: true, data: file as InputCasesFile };
}

export function validateOutputResultsFile(raw: unknown): {
  valid: boolean;
  error?: string;
  data?: OutputResultsFile;
} {
  if (!raw || typeof raw !== 'object') {
    return { valid: false, error: 'Decrypted results structure is invalid.' };
  }
  const file = raw as Partial<OutputResultsFile>;
  if (!file.meta || typeof file.meta !== 'object') {
    return { valid: false, error: 'Missing results metadata.' };
  }
  const { meta, rows } = file;
  if (
    !isNonEmptyString(meta.file_id) ||
    !isNonEmptyString(meta.input_sha256) ||
    !isNonEmptyString(meta.reviewer_id) ||
    typeof meta.file_date !== 'string' ||
    !DATE_RE.test(meta.file_date) ||
    !isValidIso(meta.exported_at) ||
    !isNonNegInt(meta.row_count)
  ) {
    return { valid: false, error: 'Results metadata is incomplete or invalid.' };
  }
  if (!Array.isArray(rows) || rows.length !== meta.row_count) {
    return { valid: false, error: 'Results row count does not match metadata.' };
  }
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i] as Partial<OutputRow>;
    if (!row || !isNonEmptyString(row.case_id)) {
      return { valid: false, error: `Results row ${i + 1}: missing case_id.` };
    }
    if (!row.status || !VALID_STATUSES.has(row.status)) {
      return { valid: false, error: `Results row ${i + 1}: invalid status.` };
    }
    if (typeof row.note !== 'string' || typeof row.reason_code !== 'string') {
      return { valid: false, error: `Results row ${i + 1}: invalid note or reason_code.` };
    }
    if (typeof row.audit_sample !== 'boolean') {
      return { valid: false, error: `Results row ${i + 1}: invalid audit_sample.` };
    }
  }
  return { valid: true, data: file as OutputResultsFile };
}


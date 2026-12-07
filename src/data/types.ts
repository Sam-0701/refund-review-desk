export type Category =
  | 'footwear'
  | 'apparel'
  | 'electronics'
  | 'books'
  | 'home'
  | 'beauty';

export type DeliveryProof = 'photo' | 'otp' | 'none';

export type ReviewStatus = 'approved' | 'denied' | 'needs_info' | 'pending';

export type DenyReasonCode =
  | 'shared_address'
  | 'short_weight_or_empty_return'
  | 'rapid_claim'
  | 'refund_pattern'
  | 'other';

export const DENY_REASON_OPTIONS: ReadonlyArray<{
  code: DenyReasonCode;
  label: string;
}> = [
  { code: 'shared_address', label: 'Shared address with prior abuse' },
  { code: 'short_weight_or_empty_return', label: 'Short weight or empty return' },
  { code: 'rapid_claim', label: 'Rapid claim after delivery' },
  { code: 'refund_pattern', label: 'Abnormal refund pattern vs peers' },
  { code: 'other', label: 'Other (explain in note)' },
];

export interface CaseItem {
  rank: number;
  case_id: string;
  order_id: string;
  refund_value: number;
  category: Category;
  score: number;
  reasons: string[];
  order_ts: string;
  dispatch_ts: string;
  delivery_ts: string;
  request_ts: string;
  dispatch_weight_g: number;
  returned_weight_g: number;
  items_dispatched: number;
  items_returned: number;
  delivery_proof: DeliveryProof;
  customer_refunds_90d: number;
  customer_orders_90d: number;
  account_age_days: number;
  missing_evidence: string[];
  audit_sample: boolean;
}

export interface InputCasesMeta {
  file_id: string;
  file_date: string;
  reviewer_id: string;
  row_count: number;
  output_passphrase: string;
  issued_at: string;
}

export interface InputCasesFile {
  meta: InputCasesMeta;
  cases: CaseItem[];
}

export interface CaseDecision {
  status: Exclude<ReviewStatus, 'pending'>;
  reason_code: DenyReasonCode | '';
  note: string;
  decided_at: string;
}

export interface OutputRow {
  case_id: string;
  status: ReviewStatus;
  reason_code: DenyReasonCode | '';
  note: string;
  decided_at: string;
  audit_sample: boolean;
}

export interface OutputResultsMeta {
  file_id: string;
  input_sha256: string;
  reviewer_id: string;
  file_date: string;
  exported_at: string;
  row_count: number;
  counts: {
    approved: number;
    denied: number;
    needs_info: number;
    pending: number;
  };
}

export interface OutputResultsFile {
  meta: OutputResultsMeta;
  rows: OutputRow[];
}


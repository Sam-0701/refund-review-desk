import {
  DENY_REASON_OPTIONS,
  type CaseDecision,
  type CaseItem,
  type DenyReasonCode,
  type InputCasesFile,
  type OutputResultsFile,
  type OutputRow,
} from '../data';

const VALID_REASON_CODES = new Set<string>(DENY_REASON_OPTIONS.map((o) => o.code));

export interface DecisionValidationResult {
  valid: boolean;
  error?: string;
}

export function validateDecisionInput(
  status: 'approved' | 'denied' | 'needs_info',
  reasonCode: DenyReasonCode | '',
  note: string
): DecisionValidationResult {
  if (status === 'denied') {
    if (!reasonCode || !VALID_REASON_CODES.has(reasonCode)) {
      return {
        valid: false,
        error: 'Select a reason code before denying a refund.',
      };
    }
  }
  if (status === 'needs_info') {
    if (note.trim().length === 0) {
      return {
        valid: false,
        error: 'Add a note explaining what information is needed.',
      };
    }
  }
  return { valid: true };
}

export interface DecisionSummaryCounts {
  approved: number;
  denied: number;
  needs_info: number;
  pending: number;
  decided: number;
  undecidedPositions: number[];
}

export function computeDecisionCounts(
  cases: ReadonlyArray<CaseItem>,
  decisions: Readonly<Record<string, CaseDecision>>
): DecisionSummaryCounts {
  let approved = 0;
  let denied = 0;
  let needs_info = 0;
  let pending = 0;
  const undecidedPositions: number[] = [];

  for (let i = 0; i < cases.length; i++) {
    const c = cases[i]!;
    const dec = decisions[c.case_id];
    if (!dec) {
      pending++;
      undecidedPositions.push(i + 1);
    } else if (dec.status === 'approved') {
      approved++;
    } else if (dec.status === 'denied') {
      denied++;
    } else if (dec.status === 'needs_info') {
      needs_info++;
    }
  }

  return {
    approved,
    denied,
    needs_info,
    pending,
    decided: approved + denied + needs_info,
    undecidedPositions,
  };
}

export function buildOutputResults(
  inputFile: InputCasesFile,
  inputSha256: string,
  decisions: Readonly<Record<string, CaseDecision>>,
  exportedAt: string = new Date().toISOString()
): OutputResultsFile {
  const counts = computeDecisionCounts(inputFile.cases, decisions);

  const rows: OutputRow[] = inputFile.cases.map((c) => {
    const dec = decisions[c.case_id];
    if (!dec) {
      return {
        case_id: c.case_id,
        status: 'pending',
        reason_code: '',
        note: '',
        decided_at: '',
        audit_sample: c.audit_sample,
      };
    }
    return {
      case_id: c.case_id,
      status: dec.status,
      reason_code: dec.status === 'denied' ? dec.reason_code : '',
      note: dec.note,
      decided_at: dec.decided_at,
      audit_sample: c.audit_sample,
    };
  });

  return {
    meta: {
      file_id: inputFile.meta.file_id,
      input_sha256: inputSha256,
      reviewer_id: inputFile.meta.reviewer_id,
      file_date: inputFile.meta.file_date,
      exported_at: exportedAt,
      row_count: inputFile.cases.length,
      counts: {
        approved: counts.approved,
        denied: counts.denied,
        needs_info: counts.needs_info,
        pending: counts.pending,
      },
    },
    rows,
  };
}

export function getFailureDelayMs(failureCount: number): number {
  if (failureCount < 3) return 0;
  // After 3 failures: 1s, 2s, 4s, capped at 8s
  return Math.min(8000, 1000 * 2 ** (failureCount - 3));
}


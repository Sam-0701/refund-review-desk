import type { OutputResultsFile } from '../data';

const FORMULA_TRIGGER_RE = /^[=+\-@\t\r]/;

export function neutralizeCsvFormula(value: string): string {
  if (FORMULA_TRIGGER_RE.test(value)) {
    return `'${value}`;
  }
  return value;
}

export function escapeCsvCell(raw: string | boolean | number): string {
  const str = neutralizeCsvFormula(String(raw));
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function resultsToCsv(results: OutputResultsFile): string {
  const headers = [
    'case_id',
    'status',
    'reason_code',
    'note',
    'decided_at',
    'audit_sample',
  ];

  const lines: string[] = [headers.join(',')];
  for (const row of results.rows) {
    lines.push(
      [
        escapeCsvCell(row.case_id),
        escapeCsvCell(row.status),
        escapeCsvCell(row.reason_code),
        escapeCsvCell(row.note),
        escapeCsvCell(row.decided_at),
        escapeCsvCell(row.audit_sample),
      ].join(',')
    );
  }
  return lines.join('\r\n') + '\r\n';
}


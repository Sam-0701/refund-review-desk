import { describe, expect, it } from 'vitest';
import { escapeCsvCell, neutralizeCsvFormula, resultsToCsv } from '../src/csv';
import type { OutputResultsFile } from '../src/data';

describe('CSV export and injection guard', () => {
  it('neutralizes cells beginning with =, +, -, @, tab, or carriage return', () => {
    expect(neutralizeCsvFormula('=CMD("calc")')).toBe('\'=CMD("calc")');
    expect(neutralizeCsvFormula('+1+1')).toBe("'+1+1");
    expect(neutralizeCsvFormula('-100')).toBe("'-100");
    expect(neutralizeCsvFormula('@SUM(A1:A2)')).toBe("'@SUM(A1:A2)");
    expect(neutralizeCsvFormula('\t=1')).toBe("'\t=1");
    expect(neutralizeCsvFormula('\r=1')).toBe("'\r=1");
    expect(neutralizeCsvFormula('Normal note')).toBe('Normal note');
  });

  it('properly quotes and escapes commas, double quotes, and newlines', () => {
    expect(escapeCsvCell('hello, world')).toBe('"hello, world"');
    expect(escapeCsvCell('He said "ok"')).toBe('"He said ""ok"""');
    expect(escapeCsvCell('line1\nline2')).toBe('"line1\nline2"');
    expect(escapeCsvCell('=1+1, "test"')).toBe('"\'=1+1, ""test"""');
  });

  it('produces valid CSV rows matching OutputResultsFile', () => {
    const file: OutputResultsFile = {
      meta: {
        file_id: 'B-1',
        input_sha256: 'a'.repeat(64),
        reviewer_id: 'R-014',
        file_date: '2026-12-08',
        exported_at: '2026-12-08T10:00:00.000Z',
        row_count: 2,
        counts: { approved: 1, denied: 1, needs_info: 0, pending: 0 },
      },
      rows: [
        {
          case_id: 'C-1',
          status: 'approved',
          reason_code: '',
          note: 'Checked "photo", looks good',
          decided_at: '2026-12-08T09:00:00.000Z',
          audit_sample: false,
        },
        {
          case_id: 'C-2',
          status: 'denied',
          reason_code: 'short_weight_or_empty_return',
          note: '=HYPERLINK("http://evil.example","click")',
          decided_at: '2026-12-08T09:05:00.000Z',
          audit_sample: true,
        },
      ],
    };

    const csv = resultsToCsv(file);
    const lines = csv.trim().split('\r\n');
    expect(lines).toHaveLength(3);
    expect(lines[0]).toBe('case_id,status,reason_code,note,decided_at,audit_sample');
    expect(lines[1]).toContain('"Checked ""photo"", looks good"');
    expect(lines[2]).toContain('"\'=HYPERLINK(""http://evil.example"",""click"")"');
  });
});

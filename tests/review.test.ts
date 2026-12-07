import { describe, expect, it } from 'vitest';
import { createAutosaveKey, decryptSavedProgress, getSavedSession, saveEncryptedProgress, clearSavedSession, buildOutputResults, computeDecisionCounts, validateDecisionInput } from '../src/state';
import { generateSyntheticDay, type CaseDecision } from '../src/data';

describe('review validation and export logic', () => {
  it('rejects deny without reason code and needs_info without note', () => {
    expect(validateDecisionInput('denied', '', 'optional note').valid).toBe(false);
    expect(validateDecisionInput('denied', 'short_weight_or_empty_return', '').valid).toBe(
      true
    );

    expect(validateDecisionInput('needs_info', '', '   ').valid).toBe(false);
    expect(
      validateDecisionInput('needs_info', '', 'Need courier hub weight scan').valid
    ).toBe(true);

    expect(validateDecisionInput('approved', '', '').valid).toBe(true);
  });

  it('includes pending cases in output export and preserves exact row count', () => {
    const batch = generateSyntheticDay({
      count: 12,
      seed: 101,
      fileDate: '2026-12-08',
      reviewerId: 'R-014',
    });

    const firstId = batch.payload.cases[0]!.case_id;
    const secondId = batch.payload.cases[1]!.case_id;
    const decisions: Record<string, CaseDecision> = {
      [firstId]: {
        status: 'approved',
        reason_code: '',
        note: 'Looks fine',
        decided_at: '2026-12-08T05:00:00.000Z',
      },
      [secondId]: {
        status: 'denied',
        reason_code: 'short_weight_or_empty_return',
        note: '',
        decided_at: '2026-12-08T05:02:00.000Z',
      },
    };

    const counts = computeDecisionCounts(batch.payload.cases, decisions);
    expect(counts.approved).toBe(1);
    expect(counts.denied).toBe(1);
    expect(counts.pending).toBe(10);

    const output = buildOutputResults(
      batch.payload,
      'a'.repeat(64),
      decisions,
      '2026-12-08T06:00:00.000Z'
    );
    expect(output.meta.row_count).toBe(12);
    expect(output.rows).toHaveLength(12);
    expect(output.rows.filter((r) => r.status === 'pending')).toHaveLength(10);
  });
});

describe('encrypted IndexedDB autosave', () => {
  it('keys progress by file SHA-256, decrypts on resume, and clears on export', async () => {
    const pass = 'K7QM-2XPD-9FTA-WH3N-RZ4C';
    const hashA = '1'.repeat(64);
    const hashB = '2'.repeat(64);

    const { key, saltB64, iter } = await createAutosaveKey(pass);
    await saveEncryptedProgress({
      inputSha256: hashA,
      fileName: 'cases_a.enc',
      encryptedInputText: '{"v":1}',
      autosaveKey: key,
      autosaveSaltB64: saltB64,
      autosaveIter: iter,
      progress: {
        fileDate: '2026-12-08',
        currentIndex: 3,
        decisions: {
          'CASE-1': {
            status: 'approved',
            reason_code: '',
            note: 'Checked',
            decided_at: '2026-12-08T05:00:00.000Z',
          },
        },
      },
    });

    // Different file hash finds nothing
    expect(await getSavedSession(hashB)).toBeNull();

    // Same file hash resumes and decrypts cleanly
    const rec = await getSavedSession(hashA);
    expect(rec).not.toBeNull();
    const { progress } = await decryptSavedProgress(rec!, pass);
    expect(progress.currentIndex).toBe(3);
    expect(progress.decisions['CASE-1']?.status).toBe('approved');

    // Wrong passphrase cannot decrypt autosave
    await expect(decryptSavedProgress(rec!, 'WRONG-PASS')).rejects.toThrow();

    // Clear removes session
    await clearSavedSession(hashA);
    expect(await getSavedSession(hashA)).toBeNull();
  });
});


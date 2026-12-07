import { describe, expect, it } from 'vitest';
import {
  UNIFORM_DECRYPT_ERROR,
  decryptEnvelope,
  encryptPayload,
  sha256Hex,
} from '../src/crypto';
import { resultsToCsv } from '../src/csv';
import {
  generateSyntheticDay,
  getTodayIst,
  validateFileDate,
  validateInputCasesFile,
  validateOutputResultsFile,
  type CaseDecision,
  type InputCasesFile,
  type OutputResultsFile,
} from '../src/data';
import {
  buildOutputResults,
  clearSavedSession,
  createAutosaveKey,
  decryptSavedProgress,
  getSavedSession,
  saveEncryptedProgress,
} from '../src/state';

describe('end-to-end Issuer -> Reviewer -> Results loop', () => {
  it('completes encrypted generation, review, autosave, export, decryption, and CSV export', async () => {
    const todayIst = getTodayIst();

    // 1. Issuer generates and encrypts today's batch
    const batch = generateSyntheticDay({
      count: 15,
      seed: 20261208,
      fileDate: todayIst,
      reviewerId: 'R-014',
    });

    const inputEnvelope = await encryptPayload(
      batch.payload,
      batch.inputPassphrase,
      'cases'
    );
    const encryptedInputText = JSON.stringify(inputEnvelope);
    const inputBytes = new TextEncoder().encode(encryptedInputText);
    const inputSha256 = await sha256Hex(inputBytes);

    // 2. Reviewer tries wrong passphrase -> rejected uniformly
    await expect(
      decryptEnvelope(encryptedInputText, 'BAD-PASS', 'cases')
    ).rejects.toThrow(UNIFORM_DECRYPT_ERROR);

    // 3. Reviewer unlocks with inputPassphrase
    const { data: decryptedInput } = await decryptEnvelope<InputCasesFile>(
      encryptedInputText,
      batch.inputPassphrase,
      'cases'
    );
    const validatedInput = validateInputCasesFile(decryptedInput);
    expect(validatedInput.valid).toBe(true);
    expect(validateFileDate(decryptedInput.meta.file_date).allowed).toBe(true);

    // 4. Reviewer makes decisions and saves encrypted progress to IndexedDB
    const decisions: Record<string, CaseDecision> = {
      [decryptedInput.cases[0]!.case_id]: {
        status: 'denied',
        reason_code: 'short_weight_or_empty_return',
        note: '=CMD("test")',
        decided_at: new Date().toISOString(),
      },
      [decryptedInput.cases[1]!.case_id]: {
        status: 'approved',
        reason_code: '',
        note: 'Verified intact return',
        decided_at: new Date().toISOString(),
      },
      [decryptedInput.cases[2]!.case_id]: {
        status: 'needs_info',
        reason_code: '',
        note: 'Request courier hub scan log',
        decided_at: new Date().toISOString(),
      },
    };

    const { key, saltB64, iter } = await createAutosaveKey(batch.inputPassphrase);
    await saveEncryptedProgress({
      inputSha256,
      fileName: 'cases_today.enc',
      encryptedInputText,
      autosaveKey: key,
      autosaveSaltB64: saltB64,
      autosaveIter: iter,
      progress: {
        fileDate: todayIst,
        currentIndex: 2,
        decisions,
      },
    });

    // 5. Simulate reload and resume
    const saved = await getSavedSession(inputSha256);
    expect(saved).not.toBeNull();
    const { progress: resumed } = await decryptSavedProgress(
      saved!,
      batch.inputPassphrase
    );
    expect(Object.keys(resumed.decisions)).toHaveLength(3);

    // 6. Export encrypted results using embedded output_passphrase and clear autosave
    const outputPayload = buildOutputResults(
      decryptedInput,
      inputSha256,
      resumed.decisions
    );
    const resultsEnvelope = await encryptPayload(
      outputPayload,
      decryptedInput.meta.output_passphrase,
      'results'
    );
    const encryptedResultsText = JSON.stringify(resultsEnvelope);
    await clearSavedSession(inputSha256);
    expect(await getSavedSession(inputSha256)).toBeNull();

    // 7. Results page rejects input passphrase and opens with output passphrase
    await expect(
      decryptEnvelope(encryptedResultsText, batch.inputPassphrase, 'results')
    ).rejects.toThrow(UNIFORM_DECRYPT_ERROR);

    const { data: decryptedResults } = await decryptEnvelope<OutputResultsFile>(
      encryptedResultsText,
      batch.outputPassphrase,
      'results'
    );
    expect(validateOutputResultsFile(decryptedResults).valid).toBe(true);
    expect(decryptedResults.meta.counts).toEqual({
      approved: 1,
      denied: 1,
      needs_info: 1,
      pending: 12,
    });

    // 8. CSV export neutralizes formula injection
    const csv = resultsToCsv(decryptedResults);
    expect(csv).toContain('\'=CMD(""test"")');
    expect(csv.trim().split('\r\n')).toHaveLength(16); // header + 15 cases
  });
});


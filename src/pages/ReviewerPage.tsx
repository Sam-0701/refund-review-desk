import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  DecryptionError,
  MIN_KDF_ITERATIONS,
  UNIFORM_DECRYPT_ERROR,
  encryptPayload,
  decryptEnvelope,
  sha256Hex,
} from '../crypto';
import {
  validateFileDate,
  validateInputCasesFile,
  type CaseDecision,
  type InputCasesFile,
} from '../data';
import {
  buildOutputResults,
  clearAllSavedSessions,
  clearSavedSession,
  computeDecisionCounts,
  createAutosaveKey,
  decryptSavedProgress,
  getFailureDelayMs,
  getLatestSavedSession,
  getSavedSession,
  saveEncryptedProgress,
  type SavedProgressPayload,
  type SavedSessionRecord,
} from '../state';
import { ArrowLeftIcon, ArrowRightIcon } from '../components/Icons';
import { CaseCard } from '../components/CaseCard';
import { DecisionBar } from '../components/DecisionBar';
import { FinishScreen } from '../components/FinishScreen';
import { UnlockBox } from '../components/UnlockBox';
import { triggerFileDownload } from '../utils/download';

interface ActiveSession {
  fileName: string;
  inputSha256: string;
  encryptedInputText: string;
  inputFile: InputCasesFile;
  autosaveKey: CryptoKey;
  autosaveSaltB64: string;
  autosaveIter: number;
}

interface PendingResumeOffer {
  session: ActiveSession;
  savedProgress: SavedProgressPayload;
  viaMidnightGrace: boolean;
}

function isEditableElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (target.isContentEditable) return true;
  return false;
}

export function ReviewerPage() {
  const [stage, setStage] = useState<'unlock' | 'review' | 'finish'>('unlock');

  // Unlock state
  const [selectedFile, setSelectedFile] = useState<{
    name: string;
    text: string;
    sha256: string;
  } | null>(null);
  const [savedSession, setSavedSession] = useState<SavedSessionRecord | null>(null);
  const [pendingResume, setPendingResume] = useState<PendingResumeOffer | null>(null);
  const [isDecrypting, setIsDecrypting] = useState(false);
  const [unlockError, setUnlockError] = useState('');
  const [failureCount, setFailureCount] = useState(0);
  const [cooldownSeconds, setCooldownSeconds] = useState(0);

  // Active review state
  const [session, setSession] = useState<ActiveSession | null>(null);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [decisions, setDecisions] = useState<Record<string, CaseDecision>>({});
  const [exporting, setExporting] = useState(false);
  const [exportedFilename, setExportedFilename] = useState<string | null>(null);
  const [exportError, setExportError] = useState('');
  const [autosaveStatus, setAutosaveStatus] = useState('');

  const decryptLockRef = useRef(false);

  // Load any saved session metadata from IndexedDB on mount
  useEffect(() => {
    let mounted = true;
    getLatestSavedSession()
      .then((rec) => {
        if (mounted) setSavedSession(rec);
      })
      .catch(() => {
        // IndexedDB unavailable; continue without saved session
      });
    return () => {
      mounted = false;
    };
  }, []);

  // Progressive cooldown timer after repeated decryption failures
  useEffect(() => {
    if (cooldownSeconds <= 0) return;
    const timer = window.setTimeout(() => {
      setCooldownSeconds((s) => Math.max(0, s - 1));
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [cooldownSeconds]);

  // Clear sensitive memory on unmount
  useEffect(() => {
    return () => {
      setSession(null);
      setPendingResume(null);
      setDecisions({});
    };
  }, []);

  const wipeActiveSession = useCallback(() => {
    setSession(null);
    setPendingResume(null);
    setDecisions({});
    setCurrentIndex(0);
    setExportedFilename(null);
    setExportError('');
    setAutosaveStatus('');
    setSelectedFile(null);
    setUnlockError('');
    setStage('unlock');
  }, []);

  async function handleFileSelected(file: File) {
    setUnlockError('');
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const sha256 = await sha256Hex(bytes);
      const text = new TextDecoder().decode(bytes);
      setSelectedFile({ name: file.name, text, sha256 });
    } catch {
      setUnlockError('Could not read the selected file.');
    }
  }

  function recordUnlockFailure(message: string) {
    const nextFailures = failureCount + 1;
    setFailureCount(nextFailures);
    const delayMs = getFailureDelayMs(nextFailures);
    if (delayMs > 0) {
      setCooldownSeconds(Math.ceil(delayMs / 1000));
    }
    setUnlockError(message);
  }

  async function unlockFromRawText(
    fileName: string,
    rawText: string,
    inputSha256: string,
    passphrase: string,
    autoResumeIfSaved: boolean
  ) {
    if (decryptLockRef.current) return;
    decryptLockRef.current = true;
    setIsDecrypting(true);
    setUnlockError('');

    try {
      const { data } = await decryptEnvelope<unknown>(rawText, passphrase, 'cases');
      const validation = validateInputCasesFile(data);
      if (!validation.valid || !validation.data) {
        setUnlockError(validation.error ?? 'File schema validation failed.');
        return;
      }

      const inputFile = validation.data;
      let existingRecord: SavedSessionRecord | null = null;
      try {
        existingRecord = await getSavedSession(inputSha256);
      } catch {
        existingRecord = null;
      }

      const dateCheck = validateFileDate(inputFile.meta.file_date, {
        hasSavedProgress: existingRecord !== null,
      });

      if (!dateCheck.allowed) {
        setUnlockError(dateCheck.message ?? 'This file cannot be opened today.');
        return;
      }

      setFailureCount(0);
      setCooldownSeconds(0);

      if (existingRecord) {
        try {
          const { progress, autosaveKey } = await decryptSavedProgress(
            existingRecord,
            passphrase
          );
          const nextSession: ActiveSession = {
            fileName,
            inputSha256,
            encryptedInputText: rawText,
            inputFile,
            autosaveKey,
            autosaveSaltB64: existingRecord.autosaveSaltB64,
            autosaveIter: existingRecord.autosaveIter,
          };

          if (autoResumeIfSaved) {
            setSession(nextSession);
            setDecisions(progress.decisions ?? {});
            setCurrentIndex(
              Math.max(
                0,
                Math.min(inputFile.cases.length - 1, progress.currentIndex ?? 0)
              )
            );
            setStage('review');
          } else {
            setPendingResume({
              session: nextSession,
              savedProgress: progress,
              viaMidnightGrace: dateCheck.viaMidnightGrace,
            });
          }
          return;
        } catch {
          // If saved progress was encrypted under a different or corrupted state,
          // fall through only if today's date allows fresh unlock.
          if (dateCheck.viaMidnightGrace) {
            setUnlockError(UNIFORM_DECRYPT_ERROR);
            return;
          }
        }
      }

      const { key, saltB64, iter } = await createAutosaveKey(
        passphrase,
        undefined,
        MIN_KDF_ITERATIONS
      );

      setSession({
        fileName,
        inputSha256,
        encryptedInputText: rawText,
        inputFile,
        autosaveKey: key,
        autosaveSaltB64: saltB64,
        autosaveIter: iter,
      });
      setDecisions({});
      setCurrentIndex(0);
      setStage('review');
    } catch (err) {
      if (err instanceof DecryptionError) {
        recordUnlockFailure(UNIFORM_DECRYPT_ERROR);
      } else {
        recordUnlockFailure(UNIFORM_DECRYPT_ERROR);
      }
    } finally {
      decryptLockRef.current = false;
      setIsDecrypting(false);
    }
  }

  async function handleUnlockUploaded(passphrase: string) {
    if (!selectedFile) return;
    await unlockFromRawText(
      selectedFile.name,
      selectedFile.text,
      selectedFile.sha256,
      passphrase,
      false
    );
  }

  async function handleUnlockSavedSession(passphrase: string) {
    if (!savedSession) return;
    await unlockFromRawText(
      savedSession.fileName,
      savedSession.encryptedInputText,
      savedSession.inputSha256,
      passphrase,
      true
    );
  }

  async function handleConfirmResume(choice: 'resume' | 'restart') {
    if (!pendingResume) return;
    const { session: nextSession, savedProgress, viaMidnightGrace } = pendingResume;

    if (choice === 'restart' && !viaMidnightGrace) {
      try {
        await clearSavedSession(nextSession.inputSha256);
        setSavedSession(null);
      } catch {
        // Ignore IDB clear failure
      }
      setSession(nextSession);
      setDecisions({});
      setCurrentIndex(0);
      setPendingResume(null);
      setStage('review');
      return;
    }

    setSession(nextSession);
    setDecisions(savedProgress.decisions ?? {});
    setCurrentIndex(
      Math.max(
        0,
        Math.min(nextSession.inputFile.cases.length - 1, savedProgress.currentIndex ?? 0)
      )
    );
    setPendingResume(null);
    setStage('review');
  }

  async function handleClearSavedProgress() {
    try {
      if (session) {
        await clearSavedSession(session.inputSha256);
      } else {
        await clearAllSavedSessions();
      }
    } catch {
      // Ignore IDB errors
    }
    setSavedSession(null);
    if (session) {
      wipeActiveSession();
    } else {
      setAutosaveStatus('Saved progress cleared.');
    }
  }

  const persistProgress = useCallback(
    async (
      activeSession: ActiveSession,
      nextDecisions: Record<string, CaseDecision>,
      nextIndex: number
    ) => {
      try {
        await saveEncryptedProgress({
          inputSha256: activeSession.inputSha256,
          fileName: activeSession.fileName,
          encryptedInputText: activeSession.encryptedInputText,
          autosaveKey: activeSession.autosaveKey,
          autosaveSaltB64: activeSession.autosaveSaltB64,
          autosaveIter: activeSession.autosaveIter,
          progress: {
            fileDate: activeSession.inputFile.meta.file_date,
            currentIndex: nextIndex,
            decisions: nextDecisions,
          },
        });
        setAutosaveStatus('Saved locally (encrypted)');
      } catch {
        setAutosaveStatus('Autosave unavailable');
      }
    },
    []
  );

  function handleSaveDecision(caseId: string, decision: CaseDecision) {
    if (!session || exportedFilename) return;
    const nextDecisions = { ...decisions, [caseId]: decision };
    setDecisions(nextDecisions);
    void persistProgress(session, nextDecisions, currentIndex);
  }

  const goPrev = useCallback(() => {
    if (!session) return;
    if (stage === 'finish' && !exportedFilename) {
      setStage('review');
      setCurrentIndex(session.inputFile.cases.length - 1);
      return;
    }
    if (stage === 'review' && currentIndex > 0) {
      const nextIndex = currentIndex - 1;
      setCurrentIndex(nextIndex);
      if (!exportedFilename && Object.keys(decisions).length > 0) {
        void persistProgress(session, decisions, nextIndex);
      }
    }
  }, [session, stage, exportedFilename, currentIndex, decisions, persistProgress]);

  const goNext = useCallback(() => {
    if (!session || stage !== 'review') return;
    if (currentIndex < session.inputFile.cases.length - 1) {
      const nextIndex = currentIndex + 1;
      setCurrentIndex(nextIndex);
      if (!exportedFilename && Object.keys(decisions).length > 0) {
        void persistProgress(session, decisions, nextIndex);
      }
    } else {
      setStage('finish');
    }
  }, [session, stage, currentIndex, exportedFilename, decisions, persistProgress]);

  // Arrow key navigation disabled while typing in any text field or select
  useEffect(() => {
    if (stage !== 'review' || exportedFilename !== null) return;

    function onKeyDown(e: KeyboardEvent) {
      if (isEditableElement(e.target) || isEditableElement(document.activeElement)) {
        return;
      }
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        goPrev();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        goNext();
      }
    }

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [stage, exportedFilename, goPrev, goNext]);

  const counts = useMemo(() => {
    if (!session) {
      return {
        approved: 0,
        denied: 0,
        needs_info: 0,
        pending: 0,
        decided: 0,
        undecidedPositions: [],
      };
    }
    return computeDecisionCounts(session.inputFile.cases, decisions);
  }, [session, decisions]);

  async function handleExport() {
    if (!session || exporting || exportedFilename) return;
    setExporting(true);
    setExportError('');

    try {
      const outputPayload = buildOutputResults(
        session.inputFile,
        session.inputSha256,
        decisions
      );
      const envelope = await encryptPayload(
        outputPayload,
        session.inputFile.meta.output_passphrase,
        'results'
      );
      const safeReviewer = session.inputFile.meta.reviewer_id.replace(
        /[^A-Za-z0-9_-]/g,
        ''
      );
      const filename = `results_${session.inputFile.meta.file_date}_${safeReviewer}.enc`;
      triggerFileDownload(
        JSON.stringify(envelope, null, 2),
        filename,
        'application/octet-stream'
      );

      try {
        await clearSavedSession(session.inputSha256);
      } catch {
        // Ignore IDB clear failure
      }
      setSavedSession(null);
      // Clear output_passphrase from in-memory session after export
      setSession((prev) =>
        prev
          ? {
              ...prev,
              encryptedInputText: '',
              inputFile: {
                ...prev.inputFile,
                meta: { ...prev.inputFile.meta, output_passphrase: '' },
              },
            }
          : null
      );
      setExportedFilename(filename);
    } catch (err) {
      setExportError(
        err instanceof Error ? err.message : 'Could not encrypt and export results.'
      );
    } finally {
      setExporting(false);
    }
  }

  if (stage === 'unlock' || !session) {
    return (
      <div className="centered-stage">
        <UnlockBox
          selectedFileName={selectedFile?.name ?? null}
          savedSession={savedSession}
          resumeOffer={
            pendingResume
              ? {
                  fileName: pendingResume.session.fileName,
                  fileDate: pendingResume.session.inputFile.meta.file_date,
                  viaMidnightGrace: pendingResume.viaMidnightGrace,
                }
              : null
          }
          isDecrypting={isDecrypting}
          cooldownSeconds={cooldownSeconds}
          errorMessage={unlockError}
          onFileSelected={handleFileSelected}
          onUnlock={handleUnlockUploaded}
          onUnlockSavedSession={handleUnlockSavedSession}
          onConfirmResume={handleConfirmResume}
          onClearSavedProgress={handleClearSavedProgress}
        />
      </div>
    );
  }

  if (stage === 'finish') {
    return (
      <div className="centered-stage">
        <FinishScreen
          reviewerId={session.inputFile.meta.reviewer_id}
          fileDate={session.inputFile.meta.file_date}
          totalCases={session.inputFile.cases.length}
          counts={counts}
          exporting={exporting}
          exportedFilename={exportedFilename}
          exportError={exportError}
          onBackToReview={(targetIdx) => {
            if (exportedFilename) return;
            if (typeof targetIdx === 'number') {
              setCurrentIndex(targetIdx);
            }
            setStage('review');
          }}
          onExport={handleExport}
          onStartNewSession={wipeActiveSession}
        />
      </div>
    );
  }

  const totalCases = session.inputFile.cases.length;
  const activeCase = session.inputFile.cases[currentIndex]!;
  const progressPct = totalCases > 0 ? Math.round((counts.decided / totalCases) * 100) : 0;

  return (
    <div>
      <header className="review-topbar" aria-label="Review session progress">
        <div>
          <div className="tabular" style={{ fontWeight: 700 }}>
            Case {currentIndex + 1} of {totalCases}
          </div>
          <div className="tabular" style={{ fontSize: '0.875rem' }}>
            {session.inputFile.meta.file_date} · Reviewer{' '}
            {session.inputFile.meta.reviewer_id} · {counts.decided} decided
            {autosaveStatus ? ` · ${autosaveStatus}` : ''}
          </div>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={handleClearSavedProgress}
          >
            Clear saved progress
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => setStage('finish')}
          >
            Finish and export
          </button>
        </div>

        <div className="review-progress-track" aria-hidden="true">
          <div className="review-progress-fill" style={{ width: `${progressPct}%` }} />
        </div>
      </header>

      <div className="review-stage">
        <button
          type="button"
          className="arrow-btn review-arrow-prev"
          aria-label="Previous case"
          disabled={currentIndex === 0}
          onClick={goPrev}
        >
          <ArrowLeftIcon />
        </button>

        <div className="review-stage-card">
          <CaseCard caseItem={activeCase} />
          <DecisionBar
            caseId={activeCase.case_id}
            decision={decisions[activeCase.case_id]}
            disabled={exportedFilename !== null}
            onSaveDecision={(dec) => handleSaveDecision(activeCase.case_id, dec)}
          />
        </div>

        <button
          type="button"
          className="arrow-btn review-arrow-next"
          aria-label={
            currentIndex === totalCases - 1 ? 'Proceed to finish and export' : 'Next case'
          }
          onClick={goNext}
        >
          <ArrowRightIcon />
        </button>
      </div>
    </div>
  );
}

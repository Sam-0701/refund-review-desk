import { useEffect, useRef, useState } from 'react';
import {
  DENY_REASON_OPTIONS,
  type CaseDecision,
  type DenyReasonCode,
} from '../data';
import { validateDecisionInput } from '../state';
import { CheckIcon, CrossIcon, QuestionIcon } from './Icons';

interface DecisionBarProps {
  caseId: string;
  decision?: CaseDecision;
  disabled?: boolean;
  onSaveDecision: (decision: CaseDecision) => void;
}

export function DecisionBar({
  caseId,
  decision,
  disabled = false,
  onSaveDecision,
}: DecisionBarProps) {
  const [draftMode, setDraftMode] = useState<'approved' | 'denied' | 'needs_info' | null>(
    decision?.status ?? null
  );
  const [reasonCode, setReasonCode] = useState<DenyReasonCode | ''>(
    decision?.reason_code ?? ''
  );
  const [note, setNote] = useState<string>(decision?.note ?? '');
  const [errorMsg, setErrorMsg] = useState<string>('');
  const [statusMessage, setStatusMessage] = useState<string>('');
  const noteInputRef = useRef<HTMLTextAreaElement | null>(null);
  const debounceRef = useRef<number | null>(null);

  useEffect(() => {
    setDraftMode(decision?.status ?? null);
    setReasonCode(decision?.reason_code ?? '');
    setNote(decision?.note ?? '');
    setErrorMsg('');
    setStatusMessage('');
    if (debounceRef.current !== null) {
      window.clearTimeout(debounceRef.current);
      debounceRef.current = null;
    }
  }, [caseId, decision?.status, decision?.reason_code, decision?.note]);

  useEffect(() => {
    return () => {
      if (debounceRef.current !== null) {
        window.clearTimeout(debounceRef.current);
      }
    };
  }, []);

  function commitDecision(
    status: 'approved' | 'denied' | 'needs_info',
    nextReason: DenyReasonCode | '',
    nextNote: string
  ): boolean {
    const check = validateDecisionInput(status, nextReason, nextNote);
    if (!check.valid) {
      setErrorMsg(check.error ?? 'Check required fields.');
      return false;
    }
    setErrorMsg('');
    onSaveDecision({
      status,
      reason_code: status === 'denied' ? nextReason : '',
      note: nextNote.trim(),
      decided_at: new Date().toISOString(),
    });
    if (status === 'approved') {
      setStatusMessage('Refund approved');
    } else if (status === 'denied') {
      setStatusMessage('Refund denied');
    } else {
      setStatusMessage('Marked as needs more info');
    }
    return true;
  }

  function handleApproveClick() {
    if (disabled) return;
    setDraftMode('approved');
    setReasonCode('');
    commitDecision('approved', '', note);
  }

  function handleDenyClick() {
    if (disabled) return;
    setDraftMode('denied');
    if (reasonCode) {
      commitDecision('denied', reasonCode, note);
    } else {
      setErrorMsg('Select a reason code before denying a refund.');
      setStatusMessage('');
    }
  }

  function handleNeedsInfoClick() {
    if (disabled) return;
    setDraftMode('needs_info');
    if (note.trim().length > 0) {
      commitDecision('needs_info', '', note);
    } else {
      setErrorMsg('Add a note explaining what information is needed.');
      setStatusMessage('');
      noteInputRef.current?.focus();
    }
  }

  function handleReasonChange(nextCode: DenyReasonCode | '') {
    setReasonCode(nextCode);
    if (draftMode === 'denied' && nextCode) {
      commitDecision('denied', nextCode, note);
    }
  }

  function handleNoteChange(nextNote: string) {
    setNote(nextNote);
    if (debounceRef.current !== null) {
      window.clearTimeout(debounceRef.current);
    }
    debounceRef.current = window.setTimeout(() => {
      if (disabled) return;
      if (draftMode === 'approved' && decision?.status === 'approved') {
        commitDecision('approved', '', nextNote);
      } else if (draftMode === 'denied' && reasonCode && decision?.status === 'denied') {
        commitDecision('denied', reasonCode, nextNote);
      } else if (
        draftMode === 'needs_info' &&
        decision?.status === 'needs_info' &&
        nextNote.trim().length > 0
      ) {
        commitDecision('needs_info', '', nextNote);
      }
    }, 350);
  }

  const activeSavedStatus = decision?.status ?? null;

  return (
    <section
      className="card-box"
      style={{ marginTop: '1rem' }}
      aria-label="Case decision controls"
    >
      <div className="decision-grid">
        <button
          type="button"
          className={`decision-btn${activeSavedStatus === 'approved' ? ' selected' : ''}`}
          aria-pressed={activeSavedStatus === 'approved'}
          disabled={disabled}
          onClick={handleApproveClick}
        >
          <CheckIcon />
          <span>Approve refund</span>
          {activeSavedStatus === 'approved' && (
            <span className="selected-pill">Selected</span>
          )}
        </button>

        <button
          type="button"
          className={`decision-btn${activeSavedStatus === 'denied' ? ' selected' : ''}`}
          aria-pressed={activeSavedStatus === 'denied'}
          disabled={disabled}
          onClick={handleDenyClick}
        >
          <CrossIcon />
          <span>Deny refund</span>
          {activeSavedStatus === 'denied' && (
            <span className="selected-pill">Selected</span>
          )}
        </button>

        <button
          type="button"
          className={`decision-btn${activeSavedStatus === 'needs_info' ? ' selected' : ''}`}
          aria-pressed={activeSavedStatus === 'needs_info'}
          disabled={disabled}
          onClick={handleNeedsInfoClick}
        >
          <QuestionIcon />
          <span>Needs more info</span>
          {activeSavedStatus === 'needs_info' && (
            <span className="selected-pill">Selected</span>
          )}
        </button>
      </div>

      {draftMode === 'denied' && (
        <div className="field" style={{ marginTop: '1rem', marginBottom: '0.5rem' }}>
          <label htmlFor={`reason-code-${caseId}`}>
            Denial reason code (required)
          </label>
          <div className="input-row">
            <select
              id={`reason-code-${caseId}`}
              className="select"
              value={reasonCode}
              disabled={disabled}
              onChange={(e) => handleReasonChange(e.target.value as DenyReasonCode | '')}
            >
              <option value="">Choose a reason code…</option>
              {DENY_REASON_OPTIONS.map((opt) => (
                <option key={opt.code} value={opt.code}>
                  {opt.label} ({opt.code})
                </option>
              ))}
            </select>
            <button
              type="button"
              className="btn btn-primary"
              disabled={disabled}
              onClick={() => commitDecision('denied', reasonCode, note)}
            >
              Save denial
            </button>
          </div>
        </div>
      )}

      <div className="field" style={{ marginTop: '0.75rem', marginBottom: '0.5rem' }}>
        <label htmlFor={`case-note-${caseId}`}>
          Reviewer note{' '}
          {draftMode === 'needs_info'
            ? '(required for Needs more info)'
            : '(optional)'}
        </label>
        <textarea
          ref={noteInputRef}
          id={`case-note-${caseId}`}
          className="textarea"
          value={note}
          disabled={disabled}
          placeholder={
            draftMode === 'needs_info'
              ? 'Explain what extra proof or check the team lead should request…'
              : 'Optional note for the team lead…'
          }
          onChange={(e) => handleNoteChange(e.target.value)}
        />
        {draftMode === 'needs_info' && (
          <div style={{ marginTop: '0.375rem' }}>
            <button
              type="button"
              className="btn btn-primary"
              disabled={disabled}
              onClick={() => commitDecision('needs_info', '', note)}
            >
              Save note
            </button>
          </div>
        )}
      </div>

      <div aria-live="polite" style={{ minHeight: '1.5rem' }}>
        {errorMsg && (
          <div className="banner" role="alert" style={{ marginBottom: 0 }}>
            {errorMsg}
          </div>
        )}
        {!errorMsg && statusMessage && (
          <div style={{ fontWeight: 700, fontSize: '0.9375rem' }}>{statusMessage}</div>
        )}
      </div>
    </section>
  );
}


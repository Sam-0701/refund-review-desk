import { useEffect, useRef, useState, type DragEvent, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import type { SavedSessionRecord } from '../state';

interface UnlockBoxProps {
  selectedFileName: string | null;
  savedSession: SavedSessionRecord | null;
  resumeOffer: {
    fileName: string;
    fileDate: string;
    viaMidnightGrace: boolean;
  } | null;
  isDecrypting: boolean;
  cooldownSeconds: number;
  errorMessage: string;
  onFileSelected: (file: File) => void;
  onUnlock: (passphrase: string) => void;
  onUnlockSavedSession: (passphrase: string) => void;
  onConfirmResume: (choice: 'resume' | 'restart') => void;
  onClearSavedProgress: () => void;
}

export function UnlockBox({
  selectedFileName,
  savedSession,
  resumeOffer,
  isDecrypting,
  cooldownSeconds,
  errorMessage,
  onFileSelected,
  onUnlock,
  onUnlockSavedSession,
  onConfirmResume,
  onClearSavedProgress,
}: UnlockBoxProps) {
  const [passphrase, setPassphrase] = useState('');
  const [showPassphrase, setShowPassphrase] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [fileError, setFileError] = useState('');
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setFileError('');
  }, [selectedFileName]);

  function handleIncomingFile(file: File | undefined) {
    if (!file) return;
    if (!file.name.toLowerCase().endsWith('.enc')) {
      setFileError('Only encrypted .enc case files can be opened.');
      return;
    }
    setFileError('');
    setPassphrase('');
    onFileSelected(file);
  }

  function handleDrop(e: DragEvent<HTMLDivElement>) {
    e.preventDefault();
    setDragging(false);
    const file = e.dataTransfer.files?.[0];
    handleIncomingFile(file);
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (isDecrypting || cooldownSeconds > 0 || !passphrase.trim()) return;
    if (selectedFileName) {
      onUnlock(passphrase.trim());
    } else if (savedSession) {
      onUnlockSavedSession(passphrase.trim());
    }
  }

  const combinedError = fileError || errorMessage;

  if (resumeOffer) {
    return (
      <section className="card-box" aria-label="Resume saved progress">
        <h1>Resume your saved progress?</h1>
        <p>
          Saved encrypted progress was found for <strong>{resumeOffer.fileName}</strong>{' '}
          (file date <strong className="tabular">{resumeOffer.fileDate}</strong>).
        </p>
        {resumeOffer.viaMidnightGrace && (
          <div className="banner banner-accent" role="note">
            This is yesterday&apos;s file within the 12-hour midnight IST grace window. You
            can resume and export your work, but starting over is disabled for yesterday&apos;s
            batch.
          </div>
        )}
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem' }}>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => onConfirmResume('resume')}
          >
            Resume
          </button>
          <button
            type="button"
            className="btn btn-secondary"
            disabled={resumeOffer.viaMidnightGrace}
            onClick={() => onConfirmResume('restart')}
          >
            Start over
          </button>
        </div>
      </section>
    );
  }

  const showSavedSessionForm = !selectedFileName && savedSession !== null;

  return (
    <section className="card-box" aria-label="Unlock daily case file">
      <h1>Unlock today&apos;s review file</h1>

      {!selectedFileName && (
        <>
          {showSavedSessionForm && (
            <div className="banner banner-accent" style={{ marginBottom: '1rem' }}>
              <strong>Saved progress found</strong> for{' '}
              <strong>{savedSession.fileName}</strong>. Enter your passphrase below to
              resume, or drop a new file.
            </div>
          )}

          <div
            className={`dropzone${dragging ? ' dragging' : ''}`}
            role="button"
            tabIndex={0}
            aria-label="Drop today's case file here, or choose a file"
            onClick={() => fileInputRef.current?.click()}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                fileInputRef.current?.click();
              }
            }}
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={handleDrop}
          >
            <p style={{ margin: '0 0 0.75rem 0', fontWeight: 600 }}>
              Drop today&apos;s case file here, or choose a file
            </p>
            <span className="btn btn-secondary">Choose .enc file</span>
            <input
              ref={fileInputRef}
              type="file"
              accept=".enc"
              className="sr-only"
              onChange={(e) => {
                handleIncomingFile(e.target.files?.[0]);
                e.target.value = '';
              }}
            />
          </div>
        </>
      )}

      {(selectedFileName || showSavedSessionForm) && (
        <form onSubmit={handleSubmit} style={{ marginTop: '1rem' }}>
          {selectedFileName && (
            <div
              className="banner"
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: '0.5rem',
              }}
            >
              <span>
                File: <strong>{selectedFileName}</strong>
              </span>
              <button
                type="button"
                className="btn btn-secondary"
                style={{ padding: '0.25rem 0.625rem', fontSize: '0.8125rem' }}
                disabled={isDecrypting}
                onClick={() => fileInputRef.current?.click()}
              >
                Change file
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept=".enc"
                className="sr-only"
                onChange={(e) => {
                  handleIncomingFile(e.target.files?.[0]);
                  e.target.value = '';
                }}
              />
            </div>
          )}

          <div className="field">
            <label htmlFor="reviewer-passphrase">Passphrase</label>
            <div className="input-row">
              <input
                id="reviewer-passphrase"
                className="input mono"
                type={showPassphrase ? 'text' : 'password'}
                value={passphrase}
                disabled={isDecrypting}
                autoComplete="off"
                placeholder="XXXX-XXXX-XXXX-XXXX-XXXX"
                onChange={(e) => setPassphrase(e.target.value)}
              />
              <button
                type="button"
                className="btn btn-secondary"
                aria-pressed={showPassphrase}
                onClick={() => setShowPassphrase((v) => !v)}
              >
                {showPassphrase ? 'Hide' : 'Show'}
              </button>
            </div>
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem', alignItems: 'center' }}>
            <button
              type="submit"
              className="btn btn-primary"
              disabled={isDecrypting || cooldownSeconds > 0 || !passphrase.trim()}
            >
              {isDecrypting
                ? 'Decrypting…'
                : cooldownSeconds > 0
                  ? `Wait ${cooldownSeconds}s…`
                  : showSavedSessionForm
                    ? 'Unlock and resume'
                    : 'Unlock'}
            </button>

            {savedSession && (
              <button
                type="button"
                className="btn btn-secondary"
                disabled={isDecrypting}
                onClick={onClearSavedProgress}
              >
                Clear saved progress
              </button>
            )}
          </div>
        </form>
      )}

      <div aria-live="polite" style={{ marginTop: '0.75rem' }}>
        {combinedError && (
          <div className="banner" role="alert">
            {combinedError}
          </div>
        )}
      </div>

      <hr className="divider" />
      <p style={{ marginBottom: 0, fontSize: '0.9375rem' }}>
        <Link to="/issuer">No file? Generate a demo file</Link>
      </p>
    </section>
  );
}


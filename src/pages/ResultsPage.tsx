import { useEffect, useMemo, useRef, useState, type DragEvent, type FormEvent } from 'react';
import { resultsToCsv } from '../csv';
import { UNIFORM_DECRYPT_ERROR, decryptEnvelope } from '../crypto';
import {
  formatIstTimestamp,
  validateOutputResultsFile,
  type OutputResultsFile,
  type ReviewStatus,
} from '../data';
import { getFailureDelayMs } from '../state';
import { triggerFileDownload } from '../utils/download';

type FilterKind = 'all' | ReviewStatus | 'audit';

export function ResultsPage() {
  const [selectedFile, setSelectedFile] = useState<{ name: string; text: string } | null>(
    null
  );
  const [passphrase, setPassphrase] = useState('');
  const [showPassphrase, setShowPassphrase] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [isDecrypting, setIsDecrypting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [failureCount, setFailureCount] = useState(0);
  const [cooldownSeconds, setCooldownSeconds] = useState(0);
  const [results, setResults] = useState<OutputResultsFile | null>(null);
  const [filter, setFilter] = useState<FilterKind>('all');

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const decryptLockRef = useRef(false);

  useEffect(() => {
    if (cooldownSeconds <= 0) return;
    const timer = window.setTimeout(() => {
      setCooldownSeconds((s) => Math.max(0, s - 1));
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [cooldownSeconds]);

  useEffect(() => {
    return () => {
      setResults(null);
      setPassphrase('');
    };
  }, []);

  async function handleIncomingFile(file: File | undefined) {
    if (!file) return;
    if (!file.name.toLowerCase().endsWith('.enc')) {
      setErrorMsg('Only encrypted .enc results files can be opened.');
      return;
    }
    setErrorMsg('');
    setPassphrase('');
    try {
      const text = await file.text();
      setSelectedFile({ name: file.name, text });
    } catch {
      setErrorMsg('Could not read the selected file.');
    }
  }

  function handleDrop(e: DragEvent<HTMLDivElement>) {
    e.preventDefault();
    setDragging(false);
    handleIncomingFile(e.dataTransfer.files?.[0]);
  }

  async function handleUnlock(e: FormEvent) {
    e.preventDefault();
    if (!selectedFile || !passphrase.trim() || decryptLockRef.current || cooldownSeconds > 0) {
      return;
    }

    decryptLockRef.current = true;
    setIsDecrypting(true);
    setErrorMsg('');

    try {
      const { data } = await decryptEnvelope<unknown>(
        selectedFile.text,
        passphrase.trim(),
        'results'
      );
      const validated = validateOutputResultsFile(data);
      if (!validated.valid || !validated.data) {
        setErrorMsg(validated.error ?? 'Results file validation failed.');
        return;
      }

      setResults(validated.data);
      setFailureCount(0);
      setCooldownSeconds(0);
      setPassphrase('');
    } catch {
      const nextFail = failureCount + 1;
      setFailureCount(nextFail);
      const delayMs = getFailureDelayMs(nextFail);
      if (delayMs > 0) {
        setCooldownSeconds(Math.ceil(delayMs / 1000));
      }
      setErrorMsg(UNIFORM_DECRYPT_ERROR);
    } finally {
      decryptLockRef.current = false;
      setIsDecrypting(false);
    }
  }

  function handleLockAndClear() {
    setResults(null);
    setSelectedFile(null);
    setPassphrase('');
    setErrorMsg('');
    setFilter('all');
  }

  const filteredRows = useMemo(() => {
    if (!results) return [];
    if (filter === 'all') return results.rows;
    if (filter === 'audit') return results.rows.filter((r) => r.audit_sample);
    return results.rows.filter((r) => r.status === filter);
  }, [results, filter]);

  if (!results) {
    return (
      <div className="centered-stage">
        <section className="card-box" aria-label="Unlock encrypted results">
          <h1>Results desk</h1>
          <p>
            Upload the reviewer&apos;s encrypted <code>.enc</code> results file and enter
            the team lead&apos;s output passphrase.
          </p>

          {!selectedFile && (
            <div
              className={`dropzone${dragging ? ' dragging' : ''}`}
              role="button"
              tabIndex={0}
              aria-label="Drop results file here, or choose a file"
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
                Drop the encrypted results file here, or choose a file
              </p>
              <span className="btn btn-secondary">Choose .enc file</span>
              <input
                ref={fileInputRef}
                type="file"
                accept=".enc"
                className="sr-only"
                onChange={(e) => {
                  void handleIncomingFile(e.target.files?.[0]);
                  e.target.value = '';
                }}
              />
            </div>
          )}

          {selectedFile && (
            <form onSubmit={handleUnlock} style={{ marginTop: '1rem' }}>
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
                  File: <strong>{selectedFile.name}</strong>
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
                    void handleIncomingFile(e.target.files?.[0]);
                    e.target.value = '';
                  }}
                />
              </div>

              <div className="field">
                <label htmlFor="results-passphrase">Output passphrase</label>
                <div className="input-row">
                  <input
                    id="results-passphrase"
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

              <button
                type="submit"
                className="btn btn-primary"
                disabled={isDecrypting || cooldownSeconds > 0 || !passphrase.trim()}
              >
                {isDecrypting
                  ? 'Decrypting…'
                  : cooldownSeconds > 0
                    ? `Wait ${cooldownSeconds}s…`
                    : 'Open results'}
              </button>
            </form>
          )}

          <div aria-live="polite" style={{ marginTop: '0.75rem' }}>
            {errorMsg && (
              <div className="banner" role="alert">
                {errorMsg}
              </div>
            )}
          </div>
        </section>
      </div>
    );
  }

  const csvFilename = `results_${results.meta.file_date}_${results.meta.reviewer_id.replace(/[^A-Za-z0-9_-]/g, '')}.csv`;

  return (
    <section className="card-box" style={{ maxWidth: '64rem' }} aria-label="Results summary">
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: '0.75rem',
        }}
      >
        <div>
          <h1 style={{ marginBottom: '0.25rem' }}>Review results summary</h1>
          <div className="tabular" style={{ fontSize: '0.875rem' }}>
            Batch <strong>{results.meta.file_id}</strong> · Reviewer{' '}
            <strong>{results.meta.reviewer_id}</strong> · File date{' '}
            <strong>{results.meta.file_date}</strong> · Exported{' '}
            {formatIstTimestamp(results.meta.exported_at)}
          </div>
          <div className="mono" style={{ fontSize: '0.75rem', marginTop: '0.25rem' }}>
            Input SHA-256: {results.meta.input_sha256.slice(0, 16)}…
          </div>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() =>
              triggerFileDownload(
                resultsToCsv(results),
                csvFilename,
                'text/csv;charset=utf-8'
              )
            }
          >
            Download CSV
          </button>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={handleLockAndClear}
          >
            Lock and clear
          </button>
        </div>
      </div>

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(9rem, 1fr))',
          gap: '0.75rem',
          margin: '1rem 0',
        }}
      >
        <div className="banner" style={{ marginBottom: 0 }}>
          <div style={{ fontSize: '0.8125rem', fontWeight: 600 }}>Approved</div>
          <div className="tabular" style={{ fontSize: '1.375rem', fontWeight: 700 }}>
            {results.meta.counts.approved}
          </div>
        </div>
        <div className="banner" style={{ marginBottom: 0 }}>
          <div style={{ fontSize: '0.8125rem', fontWeight: 600 }}>Denied</div>
          <div className="tabular" style={{ fontSize: '1.375rem', fontWeight: 700 }}>
            {results.meta.counts.denied}
          </div>
        </div>
        <div className="banner" style={{ marginBottom: 0 }}>
          <div style={{ fontSize: '0.8125rem', fontWeight: 600 }}>Needs more info</div>
          <div className="tabular" style={{ fontSize: '1.375rem', fontWeight: 700 }}>
            {results.meta.counts.needs_info}
          </div>
        </div>
        <div className="banner" style={{ marginBottom: 0 }}>
          <div style={{ fontSize: '0.8125rem', fontWeight: 600 }}>Pending</div>
          <div className="tabular" style={{ fontSize: '1.375rem', fontWeight: 700 }}>
            {results.meta.counts.pending}
          </div>
        </div>
      </div>

      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          gap: '0.5rem',
          alignItems: 'center',
          marginBottom: '0.75rem',
        }}
      >
        <label htmlFor="results-filter" style={{ fontWeight: 600 }}>
          Filter rows:
        </label>
        <select
          id="results-filter"
          className="select"
          style={{ width: 'auto' }}
          value={filter}
          onChange={(e) => setFilter(e.target.value as FilterKind)}
        >
          <option value="all">All ({results.rows.length})</option>
          <option value="approved">Approved ({results.meta.counts.approved})</option>
          <option value="denied">Denied ({results.meta.counts.denied})</option>
          <option value="needs_info">
            Needs more info ({results.meta.counts.needs_info})
          </option>
          <option value="pending">Pending ({results.meta.counts.pending})</option>
          <option value="audit">
            Blind audit sample ({results.rows.filter((r) => r.audit_sample).length})
          </option>
        </select>
      </div>

      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Case ID</th>
              <th>Status</th>
              <th>Reason code</th>
              <th>Note</th>
              <th>Decided at</th>
              <th>Audit sample</th>
            </tr>
          </thead>
          <tbody>
            {filteredRows.map((row) => (
              <tr key={row.case_id}>
                <td className="mono">{row.case_id}</td>
                <td>{row.status}</td>
                <td className="mono">{row.reason_code || '—'}</td>
                <td>{row.note || '—'}</td>
                <td className="tabular">
                  {row.decided_at ? formatIstTimestamp(row.decided_at) : '—'}
                </td>
                <td>{row.audit_sample ? 'Yes' : 'No'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { encryptPayload } from '../crypto';
import { generateSyntheticDay, getTodayIst } from '../data';
import { DEFAULT_EXCEPTION_ADDRESSES } from '../scoring';
import { triggerFileDownload } from '../utils/download';

interface IssuedResult {
  filename: string;
  encryptedJson: string;
  inputPassphrase: string;
  outputPassphrase: string;
  fileDate: string;
  reviewerId: string;
  totalCases: number;
  flaggedCount: number;
  auditSampleCount: number;
}

export function IssuerPage() {
  const todayIst = getTodayIst();
  const [reviewerId, setReviewerId] = useState('R-014');
  const [fileDate, setFileDate] = useState(todayIst);
  const [caseCount, setCaseCount] = useState(40);
  const [seed, setSeed] = useState(20261208);
  const [exceptionList, setExceptionList] = useState<string[]>([
    ...DEFAULT_EXCEPTION_ADDRESSES,
  ]);
  const [newException, setNewException] = useState('');
  const [generating, setGenerating] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [issued, setIssued] = useState<IssuedResult | null>(null);
  const [copiedField, setCopiedField] = useState<'input' | 'output' | null>(null);

  function handleAddException(e: FormEvent) {
    e.preventDefault();
    const trimmed = newException.trim();
    if (!trimmed) return;
    if (!exceptionList.includes(trimmed)) {
      setExceptionList((prev) => [...prev, trimmed]);
    }
    setNewException('');
  }

  function handleRemoveException(addr: string) {
    setExceptionList((prev) => prev.filter((item) => item !== addr));
  }

  function handleRandomizeSeed() {
    const buf = new Uint32Array(1);
    crypto.getRandomValues(buf);
    setSeed((buf[0]! % 90000000) + 10000000);
  }

  async function handleGenerate() {
    if (generating) return;
    setGenerating(true);
    setErrorMsg('');
    setCopiedField(null);

    try {
      const batch = generateSyntheticDay({
        count: caseCount,
        seed,
        fileDate,
        reviewerId,
        exceptionList,
      });

      const envelope = await encryptPayload(
        batch.payload,
        batch.inputPassphrase,
        'cases'
      );
      const encryptedJson = JSON.stringify(envelope, null, 2);
      const safeReviewer = (reviewerId.trim() || 'R-014').replace(/[^A-Za-z0-9_-]/g, '');
      const filename = `cases_${fileDate}_${safeReviewer}.enc`;

      setIssued({
        filename,
        encryptedJson,
        inputPassphrase: batch.inputPassphrase,
        outputPassphrase: batch.outputPassphrase,
        fileDate,
        reviewerId: batch.payload.meta.reviewer_id,
        totalCases: batch.summary.totalCases,
        flaggedCount: batch.summary.flaggedCount,
        auditSampleCount: batch.summary.auditSampleCount,
      });
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Could not generate encrypted case file.'
      );
    } finally {
      setGenerating(false);
    }
  }

  async function handleCopy(value: string, field: 'input' | 'output') {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedField(field);
      setTimeout(() => setCopiedField(null), 2000);
    } catch {
      // Clipboard may be unavailable in restricted contexts; value stays visible for manual copy.
    }
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem', alignItems: 'center' }}>
      <section className="card-box">
        <h1>Issuer demo pipeline</h1>

        <div className="banner banner-accent" role="note">
          <strong>Demo stand-in:</strong> In production, scoring and encryption run on a
          server using live order, courier, warehouse, and payment records. This page
          generates synthetic cases in your browser so you can test the full workflow
          without private customer data. The score only sorts the review queue; it never
          blocks or approves a refund.
        </div>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(12rem, 1fr))',
            gap: '1rem',
          }}
        >
          <div className="field">
            <label htmlFor="issuer-reviewer-id">Reviewer ID</label>
            <input
              id="issuer-reviewer-id"
              className="input"
              type="text"
              value={reviewerId}
              onChange={(e) => setReviewerId(e.target.value)}
            />
          </div>

          <div className="field">
            <label htmlFor="issuer-file-date">File date (IST)</label>
            <input
              id="issuer-file-date"
              className="input tabular"
              type="date"
              value={fileDate}
              onChange={(e) => setFileDate(e.target.value)}
            />
          </div>

          <div className="field">
            <label htmlFor="issuer-case-count">Case count (10–200)</label>
            <input
              id="issuer-case-count"
              className="input tabular"
              type="number"
              min={10}
              max={200}
              value={caseCount}
              onChange={(e) =>
                setCaseCount(Math.max(10, Math.min(200, Number(e.target.value) || 40)))
              }
            />
          </div>

          <div className="field">
            <label htmlFor="issuer-seed">Generator seed</label>
            <div className="input-row">
              <input
                id="issuer-seed"
                className="input tabular"
                type="number"
                value={seed}
                onChange={(e) => setSeed(Number(e.target.value) || 1)}
              />
              <button
                type="button"
                className="btn btn-secondary"
                onClick={handleRandomizeSeed}
              >
                New seed
              </button>
            </div>
          </div>
        </div>

        {fileDate !== todayIst && (
          <div className="banner" role="status" aria-live="polite">
            Note: Today in IST is <strong className="tabular">{todayIst}</strong>. A file
            dated <strong className="tabular">{fileDate}</strong> will be blocked by the
            Reviewer date gate (useful for testing date-gate enforcement).
          </div>
        )}

        <hr className="divider" />

        <h2>Shared-address exception list</h2>
        <p>
          Hostels, offices, and large housing societies placed here do not trigger the
          shared-address signal, preventing common false positives.
        </p>

        <form onSubmit={handleAddException} className="input-row" style={{ marginBottom: '0.75rem' }}>
          <label htmlFor="exception-input" className="sr-only">
            Add exception address
          </label>
          <input
            id="exception-input"
            className="input"
            type="text"
            placeholder="Add hostel, office, or housing society address"
            value={newException}
            onChange={(e) => setNewException(e.target.value)}
          />
          <button type="submit" className="btn btn-secondary">
            Add address
          </button>
        </form>

        <ul style={{ paddingLeft: '1.25rem', margin: '0 0 1rem 0' }}>
          {exceptionList.map((addr) => (
            <li
              key={addr}
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '0.5rem',
                marginBottom: '0.375rem',
              }}
            >
              <span>{addr}</span>
              <button
                type="button"
                className="btn btn-secondary"
                style={{ padding: '0.25rem 0.625rem', fontSize: '0.8125rem' }}
                onClick={() => handleRemoveException(addr)}
              >
                Remove
              </button>
            </li>
          ))}
        </ul>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem', alignItems: 'center' }}>
          <button
            type="button"
            className="btn btn-primary"
            disabled={generating}
            onClick={handleGenerate}
          >
            {generating ? 'Scoring and encrypting…' : 'Generate encrypted case file'}
          </button>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => setExceptionList([...DEFAULT_EXCEPTION_ADDRESSES])}
          >
            Reset exception list
          </button>
        </div>

        <div aria-live="polite" style={{ marginTop: '0.75rem' }}>
          {errorMsg && (
            <div className="banner" role="alert">
              {errorMsg}
            </div>
          )}
        </div>
      </section>

      {issued && (
        <section className="card-box" aria-live="polite">
          <h2>Encrypted case file ready</h2>
          <p className="tabular">
            Generated <strong>{issued.totalCases}</strong> ranked cases for reviewer{' '}
            <strong>{issued.reviewerId}</strong> ({issued.fileDate}):{' '}
            <strong>{issued.flaggedCount}</strong> triggered one or more risk signals, and{' '}
            <strong>{issued.auditSampleCount}</strong> low-scoring cases were mixed in as a
            blind audit sample.
          </p>

          <div className="field">
            <label htmlFor="issued-input-pass">
              Input passphrase (give to reviewer for Reviewer page)
            </label>
            <div className="input-row">
              <input
                id="issued-input-pass"
                className="input mono"
                type="text"
                readOnly
                value={issued.inputPassphrase}
              />
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => handleCopy(issued.inputPassphrase, 'input')}
              >
                {copiedField === 'input' ? 'Copied' : 'Copy'}
              </button>
            </div>
          </div>

          <div className="field">
            <label htmlFor="issued-output-pass">
              Output passphrase (keep with team lead for Results page)
            </label>
            <div className="input-row">
              <input
                id="issued-output-pass"
                className="input mono"
                type="text"
                readOnly
                value={issued.outputPassphrase}
              />
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => handleCopy(issued.outputPassphrase, 'output')}
              >
                {copiedField === 'output' ? 'Copied' : 'Copy'}
              </button>
            </div>
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem', marginTop: '1rem' }}>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() =>
                triggerFileDownload(
                  issued.encryptedJson,
                  issued.filename,
                  'application/octet-stream'
                )
              }
            >
              Download {issued.filename}
            </button>
            <Link to="/" className="btn btn-secondary">
              Go to Reviewer page
            </Link>
          </div>
        </section>
      )}
    </div>
  );
}

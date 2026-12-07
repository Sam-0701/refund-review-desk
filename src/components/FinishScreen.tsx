import { Link } from 'react-router-dom';
import type { DecisionSummaryCounts } from '../state';

interface FinishScreenProps {
  reviewerId: string;
  fileDate: string;
  totalCases: number;
  counts: DecisionSummaryCounts;
  exporting: boolean;
  exportedFilename: string | null;
  exportError: string;
  onBackToReview: (targetIndex?: number) => void;
  onExport: () => void;
  onStartNewSession: () => void;
}

export function FinishScreen({
  reviewerId,
  fileDate,
  totalCases,
  counts,
  exporting,
  exportedFilename,
  exportError,
  onBackToReview,
  onExport,
  onStartNewSession,
}: FinishScreenProps) {
  const isLocked = exportedFilename !== null;
  const firstPendingPos = counts.undecidedPositions[0];

  return (
    <section className="card-box" aria-label="Finish and export review">
      <h1>{isLocked ? 'Results exported' : 'Finish and export'}</h1>
      <p className="tabular">
        Reviewer <strong>{reviewerId}</strong> · File date <strong>{fileDate}</strong> ·{' '}
        <strong>{totalCases}</strong> total cases
      </p>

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
            {counts.approved}
          </div>
        </div>
        <div className="banner" style={{ marginBottom: 0 }}>
          <div style={{ fontSize: '0.8125rem', fontWeight: 600 }}>Denied</div>
          <div className="tabular" style={{ fontSize: '1.375rem', fontWeight: 700 }}>
            {counts.denied}
          </div>
        </div>
        <div className="banner" style={{ marginBottom: 0 }}>
          <div style={{ fontSize: '0.8125rem', fontWeight: 600 }}>Needs more info</div>
          <div className="tabular" style={{ fontSize: '1.375rem', fontWeight: 700 }}>
            {counts.needs_info}
          </div>
        </div>
        <div className="banner" style={{ marginBottom: 0 }}>
          <div style={{ fontSize: '0.8125rem', fontWeight: 600 }}>Pending</div>
          <div className="tabular" style={{ fontSize: '1.375rem', fontWeight: 700 }}>
            {counts.pending}
          </div>
        </div>
      </div>

      {!isLocked && counts.pending > 0 && (
        <div className="banner banner-accent" role="alert">
          <strong>
            {counts.pending} {counts.pending === 1 ? 'case is' : 'cases are'} still
            pending.
          </strong>{' '}
          Pending cases will be exported with status <code>pending</code> and never
          dropped.
          <div className="tabular" style={{ marginTop: '0.375rem' }}>
            Undecided positions: {counts.undecidedPositions.join(', ')}
          </div>
        </div>
      )}

      {!isLocked ? (
        <>
          <p>
            This file can only be opened in the Results page with the output passphrase.
            Exporting clears your saved browser progress and locks this session
            read-only.
          </p>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem' }}>
            <button
              type="button"
              className="btn btn-primary"
              disabled={exporting}
              onClick={onExport}
            >
              {exporting ? 'Encrypting results…' : 'Download results'}
            </button>

            {firstPendingPos !== undefined && (
              <button
                type="button"
                className="btn btn-secondary"
                disabled={exporting}
                onClick={() => onBackToReview(firstPendingPos - 1)}
              >
                Go to first undecided (case #{firstPendingPos})
              </button>
            )}

            <button
              type="button"
              className="btn btn-secondary"
              disabled={exporting}
              onClick={() => onBackToReview()}
            >
              Back to review
            </button>
          </div>
        </>
      ) : (
        <div className="banner banner-accent" role="status" aria-live="polite">
          <p style={{ marginTop: 0 }}>
            Downloaded <strong>{exportedFilename}</strong>. This file can only be opened
            in the Results page with the output passphrase.
          </p>
          <p style={{ marginBottom: '0.75rem' }}>
            Session is now locked read-only and browser autosave has been cleared.
          </p>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem' }}>
            <Link to="/results" className="btn btn-primary">
              Go to Results page
            </Link>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={onStartNewSession}
            >
              Open another case file
            </button>
          </div>
        </div>
      )}

      {exportError && (
        <div className="banner" role="alert" style={{ marginTop: '1rem' }}>
          {exportError}
        </div>
      )}
    </section>
  );
}


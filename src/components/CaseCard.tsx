import type { CaseItem } from '../data';
import { Timeline } from './Timeline';
import { WeightBar } from './WeightBar';

interface CaseCardProps {
  caseItem: CaseItem;
}

function formatCategory(cat: CaseItem['category']): string {
  return cat.charAt(0).toUpperCase() + cat.slice(1);
}

function formatProof(proof: CaseItem['delivery_proof']): string {
  if (proof === 'photo') return 'Photo on file';
  if (proof === 'otp') return 'OTP verified';
  return 'None';
}

export function CaseCard({ caseItem }: CaseCardProps) {
  return (
    <article className="card-box" aria-label={`Case ${caseItem.case_id}`}>
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          justifyContent: 'space-between',
          alignItems: 'baseline',
          gap: '0.75rem',
        }}
      >
        <div>
          <h2 style={{ marginBottom: '0.25rem' }}>{caseItem.case_id}</h2>
          <div className="tabular" style={{ fontSize: '0.875rem' }}>
            Order {caseItem.order_id} · Queue rank #{caseItem.rank} ·{' '}
            {formatCategory(caseItem.category)}
          </div>
        </div>

        <div style={{ textAlign: 'right' }}>
          <div style={{ fontSize: '0.8125rem', fontWeight: 600 }}>Refund value</div>
          <div
            className="tabular"
            style={{ fontSize: '1.375rem', fontWeight: 700, color: 'var(--burnt-lake)' }}
          >
            INR {caseItem.refund_value.toLocaleString('en-IN')}
          </div>
        </div>
      </div>

      <hr className="divider" />

      {caseItem.missing_evidence.length > 0 && (
        <div
          className="banner banner-accent"
          role="note"
          aria-label="Missing evidence warning"
        >
          <strong>Missing evidence (check before denying):</strong>
          <ul style={{ margin: '0.25rem 0 0 0', paddingLeft: '1.25rem' }}>
            {caseItem.missing_evidence.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
          <div style={{ fontSize: '0.875rem', marginTop: '0.25rem' }}>
            Missing courier evidence often reflects transit or scan gaps rather than
            customer abuse.
          </div>
        </div>
      )}

      <section aria-label="Why flagged">
        <strong style={{ fontSize: '0.9375rem' }}>Why flagged</strong>
        {caseItem.reasons.length > 0 ? (
          <ul style={{ margin: '0.375rem 0 0 0', paddingLeft: '1.25rem' }}>
            {caseItem.reasons.map((reason) => (
              <li key={reason}>{reason}</li>
            ))}
          </ul>
        ) : (
          <p style={{ margin: '0.375rem 0 0 0' }}>
            No automated risk signals fired for this case.
          </p>
        )}
      </section>

      <hr className="divider" />

      <WeightBar
        dispatchWeightG={caseItem.dispatch_weight_g}
        returnedWeightG={caseItem.returned_weight_g}
      />

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(12rem, 1fr))',
          gap: '0.75rem 1rem',
          marginTop: '0.75rem',
        }}
      >
        <div>
          <div style={{ fontSize: '0.8125rem', fontWeight: 600 }}>Items returned</div>
          <div className="tabular" style={{ fontWeight: 600 }}>
            {caseItem.items_returned} of {caseItem.items_dispatched} dispatched
          </div>
        </div>

        <div>
          <div style={{ fontSize: '0.8125rem', fontWeight: 600 }}>Delivery proof</div>
          <div style={{ fontWeight: 600 }}>{formatProof(caseItem.delivery_proof)}</div>
        </div>

        <div>
          <div style={{ fontSize: '0.8125rem', fontWeight: 600 }}>
            Customer 90-day history
          </div>
          <div className="tabular" style={{ fontWeight: 600 }}>
            {caseItem.customer_refunds_90d} refunds in {caseItem.customer_orders_90d}{' '}
            orders · account age {caseItem.account_age_days} days
          </div>
        </div>
      </div>

      <hr className="divider" />

      <Timeline
        orderTs={caseItem.order_ts}
        dispatchTs={caseItem.dispatch_ts}
        deliveryTs={caseItem.delivery_ts}
        requestTs={caseItem.request_ts}
      />

      <p style={{ fontSize: '0.8125rem', margin: '1rem 0 0 0' }}>
        Queue order only prioritizes review. You decide every refund.
      </p>
    </article>
  );
}


import { formatIstTimestamp } from '../data';

interface TimelineProps {
  orderTs: string;
  dispatchTs: string;
  deliveryTs: string;
  requestTs: string;
}

export function Timeline({
  orderTs,
  dispatchTs,
  deliveryTs,
  requestTs,
}: TimelineProps) {
  const deliveryMs = Date.parse(deliveryTs);
  const requestMs = Date.parse(requestTs);
  const gapHours =
    !Number.isNaN(deliveryMs) && !Number.isNaN(requestMs)
      ? Math.max(0, Math.round(((requestMs - deliveryMs) / (1000 * 60 * 60)) * 10) / 10)
      : null;

  return (
    <section aria-label="Order and refund timeline" style={{ marginTop: '0.75rem' }}>
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          justifyContent: 'space-between',
          alignItems: 'baseline',
          gap: '0.5rem',
          marginBottom: '0.5rem',
        }}
      >
        <strong style={{ fontSize: '0.9375rem' }}>Timeline</strong>
        {gapHours !== null && (
          <span className="tabular" style={{ fontSize: '0.875rem', fontWeight: 700 }}>
            Delivery to request gap: {gapHours} hours
          </span>
        )}
      </div>

      <dl
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(11rem, 1fr))',
          gap: '0.5rem 1rem',
          margin: 0,
        }}
      >
        <div>
          <dt style={{ fontSize: '0.8125rem', fontWeight: 600 }}>Ordered</dt>
          <dd className="tabular" style={{ margin: 0, fontSize: '0.875rem' }}>
            {formatIstTimestamp(orderTs)}
          </dd>
        </div>
        <div>
          <dt style={{ fontSize: '0.8125rem', fontWeight: 600 }}>Dispatched</dt>
          <dd className="tabular" style={{ margin: 0, fontSize: '0.875rem' }}>
            {formatIstTimestamp(dispatchTs)}
          </dd>
        </div>
        <div>
          <dt style={{ fontSize: '0.8125rem', fontWeight: 600 }}>Delivered</dt>
          <dd className="tabular" style={{ margin: 0, fontSize: '0.875rem' }}>
            {formatIstTimestamp(deliveryTs)}
          </dd>
        </div>
        <div>
          <dt style={{ fontSize: '0.8125rem', fontWeight: 600 }}>Refund requested</dt>
          <dd className="tabular" style={{ margin: 0, fontSize: '0.875rem' }}>
            {formatIstTimestamp(requestTs)}
          </dd>
        </div>
      </dl>
    </section>
  );
}


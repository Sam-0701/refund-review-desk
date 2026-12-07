interface WeightBarProps {
  dispatchWeightG: number;
  returnedWeightG: number;
}

export function WeightBar({ dispatchWeightG, returnedWeightG }: WeightBarProps) {
  const maxWeight = Math.max(dispatchWeightG, returnedWeightG, 1);
  const dispatchPct = Math.round((dispatchWeightG / maxWeight) * 100);
  const returnedPct = Math.round((returnedWeightG / maxWeight) * 100);
  const diffG = returnedWeightG - dispatchWeightG;
  const diffPct =
    dispatchWeightG > 0 ? Math.round((diffG / dispatchWeightG) * 100) : 0;

  let deltaSummary = 'Matches dispatch weight';
  if (diffG < 0) {
    deltaSummary = `${Math.abs(diffG).toLocaleString('en-IN')} g lighter (${diffPct}%)`;
  } else if (diffG > 0) {
    deltaSummary = `${diffG.toLocaleString('en-IN')} g heavier (+${diffPct}%)`;
  }

  return (
    <section aria-label="Parcel weight comparison" style={{ marginTop: '0.75rem' }}>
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
        <strong style={{ fontSize: '0.9375rem' }}>Weight comparison</strong>
        <span className="tabular" style={{ fontSize: '0.875rem', fontWeight: 600 }}>
          {deltaSummary}
        </span>
      </div>

      <div className="weight-bar-group">
        <div className="weight-row">
          <span style={{ fontSize: '0.875rem', fontWeight: 600 }}>Dispatched weight</span>
          <div className="weight-track" aria-hidden="true">
            <div className="weight-fill-dispatch" style={{ width: `${dispatchPct}%` }} />
          </div>
          <span className="tabular" style={{ textAlign: 'right', fontWeight: 600 }}>
            {dispatchWeightG.toLocaleString('en-IN')} g
          </span>
        </div>

        <div className="weight-row">
          <span style={{ fontSize: '0.875rem', fontWeight: 600 }}>Returned weight</span>
          <div className="weight-track" aria-hidden="true">
            <div className="weight-fill-returned" style={{ width: `${returnedPct}%` }} />
          </div>
          <span className="tabular" style={{ textAlign: 'right', fontWeight: 600 }}>
            {returnedWeightG.toLocaleString('en-IN')} g
          </span>
        </div>
      </div>
    </section>
  );
}


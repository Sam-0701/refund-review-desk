import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { useState, useEffect } from 'react';
import { CaseCard } from '../src/components/CaseCard';
import { DecisionBar } from '../src/components/DecisionBar';
import { generateSyntheticDay } from '../src/data';

function TestReviewHarness() {
  const batch = generateSyntheticDay({
    count: 10,
    seed: 777,
    fileDate: '2026-12-08',
  });
  const [index, setIndex] = useState(0);

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (e.key === 'ArrowRight') setIndex((i) => Math.min(batch.payload.cases.length - 1, i + 1));
      if (e.key === 'ArrowLeft') setIndex((i) => Math.max(0, i - 1));
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [batch.payload.cases.length]);

  const active = batch.payload.cases[index]!;
  return (
    <MemoryRouter>
      <div>
        <div data-testid="counter">
          Case {index + 1} of {batch.payload.cases.length}
        </div>
        <CaseCard caseItem={active} />
        <DecisionBar caseId={active.case_id} onSaveDecision={() => {}} />
      </div>
    </MemoryRouter>
  );
}

describe('CaseCard and keyboard navigation', () => {
  it('hides bare score and audit_sample while rendering plain-language reasons', () => {
    const batch = generateSyntheticDay({ count: 10, seed: 777, fileDate: '2026-12-08' });
    const auditCase = {
      ...batch.payload.cases[0]!,
      score: 0.1234,
      audit_sample: true,
    };
    const { container } = render(<CaseCard caseItem={auditCase} />);
    expect(container.textContent).not.toContain('0.1234');
    expect(container.textContent?.toLowerCase()).not.toContain('audit');
  });

  it('navigates with arrow keys only when no text field is focused', () => {
    render(<TestReviewHarness />);
    expect(screen.getByTestId('counter')).toHaveTextContent('Case 1 of 10');

    // ArrowRight navigates when focus is not in a text field
    fireEvent.keyDown(window, { key: 'ArrowRight' });
    expect(screen.getByTestId('counter')).toHaveTextContent('Case 2 of 10');

    // Focus the reviewer note textarea -> ArrowLeft/ArrowRight must NOT navigate
    const textarea = screen.getByLabelText(/Reviewer note/i);
    textarea.focus();
    fireEvent.keyDown(textarea, { key: 'ArrowLeft' });
    expect(screen.getByTestId('counter')).toHaveTextContent('Case 2 of 10');

    fireEvent.keyDown(textarea, { key: 'ArrowRight' });
    expect(screen.getByTestId('counter')).toHaveTextContent('Case 2 of 10');

    // Blur back to body -> ArrowLeft navigates back
    textarea.blur();
    fireEvent.keyDown(document.body, { key: 'ArrowLeft' });
    expect(screen.getByTestId('counter')).toHaveTextContent('Case 1 of 10');
  });
});


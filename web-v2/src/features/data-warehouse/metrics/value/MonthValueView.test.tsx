import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MonthValueView } from './MonthValueView';

describe('MonthValueView', () => {
  it('shows the formatted value and its month', () => {
    render(<MonthValueView month={{ label: 'Nov 2026', isLoading: false, value: 1200 }} format="currency:USD" />);

    expect(screen.getByText('$1,200.00')).toBeInTheDocument();
    expect(screen.getByText('Nov 2026')).toBeInTheDocument();
  });

  it('shows why there is no value', () => {
    render(<MonthValueView month={{ label: 'Nov 2026', isLoading: false, reason: 'This metric has no time field' }} />);

    expect(screen.getByLabelText('No value: This metric has no time field')).toHaveTextContent('—');
  });

  it('shows a spinner while loading', () => {
    render(<MonthValueView month={{ label: 'Nov 2026', isLoading: true }} />);

    expect(screen.getByLabelText('Loading value')).toBeInTheDocument();
  });
});

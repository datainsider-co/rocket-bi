import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ChartType } from '@/core/chart-builder/chartType';
import type { VizChanges } from '@/core/chart-builder/vizChanges';
import type { VizOptions } from '@/core/query/vizOptions';
import { DisplayTab } from './DisplayTab';
import { seriesPath } from './seriesTabs.utils';

function renderTab(type?: string) {
  const onChange = vi.fn<(changes: VizChanges) => void>();
  const viz = { chart: { type: 'column' }, plotOptions: { series: { response: { revenue: { type } } } } } as VizOptions;
  render(<DisplayTab viz={viz} onChange={onChange} chartType={ChartType.Column} series={[{ label: 'Revenue', value: 'revenue' }]} />);
  return onChange;
}

describe('DisplayTab', () => {
  it('picks a lollipop and its markers in one change', async () => {
    const onChange = renderTab();
    await userEvent.click(screen.getByRole('combobox', { name: /^Type/ }));
    await userEvent.click(screen.getByTitle('Lollipop'));
    expect(onChange.mock.calls).toEqual([[{ [seriesPath('revenue', 'type')]: 'lollipop', [seriesPath('revenue', 'marker.enabled')]: true }]]);
  });

  it('shows a stored type it does not offer as stored, and can leave it', async () => {
    const onChange = renderTab('spline');
    expect(screen.getByText('spline')).toBeInTheDocument();
    expect(onChange).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('combobox', { name: /^Type/ }));
    await userEvent.click(screen.getByTitle('Column'));
    expect(onChange).toHaveBeenCalledWith({ [seriesPath('revenue', 'type')]: 'column' });
  });
});

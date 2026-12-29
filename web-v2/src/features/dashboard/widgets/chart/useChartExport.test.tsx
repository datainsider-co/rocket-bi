import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { App } from 'antd';
import { DiProvider } from '@/app/di/DiContext';
import type { ChartWidget } from '@/core/dashboard/Widget';
import { createContainer } from '@/core/di/Container';
import { QueryService } from '@/core/query/QueryService';
import { saveBlob } from '@/shared/download/saveBlob';
import { useChartExport } from './useChartExport';

vi.mock('@/shared/download/saveBlob');

const group = (name: string) => ({ name, function: { class_name: 'group' } });
const rows = [group('region'), group('country'), group('order_date')];
const query = {
  setting: { class_name: 'pivot_table_chart_setting', columns: [group('sales_channel')], rows, values: [], formatters: [group('hidden')] },
  filterRequests: [],
  parameters: {}
};

describe('useChartExport', () => {
  it('asks the file for every row group, all rows and no hidden column', async () => {
    const blob = new Blob(['a,b']);
    const exportFile = vi.fn<QueryService['export']>(async () => blob);
    const container = createContainer([di => di.bindValue(QueryService, { export: exportFile } as unknown as QueryService)]);
    const wrapper = ({ children }: { children: ReactNode }) => (
      <App>
        <DiProvider container={container}>{children}</DiProvider>
      </App>
    );
    const widget = { id: 7, name: 'Revenue' } as ChartWidget;
    const { result } = renderHook(() => useChartExport(widget, 1, query), { wrapper });

    await act(() => result.current('csv'));

    expect(exportFile).toHaveBeenCalledWith(expect.anything(), 'csv');
    expect(exportFile.mock.calls[0]![0]).toMatchObject({
      query_setting: { class_name: 'flatten_pivot_table_chart_setting', rows, formatters: [] },
      from: -1,
      size: -1
    });
    expect(saveBlob).toHaveBeenCalledWith(blob, 'revenue.csv');
  });
});

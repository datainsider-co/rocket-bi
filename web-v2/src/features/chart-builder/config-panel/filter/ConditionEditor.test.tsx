import { expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { DiProvider } from '@/app/di/DiContext';
import type { ChartControl } from '@/core/chart-builder/chartControls';
import { newConditionData, type ConditionData } from '@/core/chart-builder/ConditionData';
import { createContainer } from '@/core/di/Container';
import { QueryService } from '@/core/query/QueryService';
import { ConditionEditor } from './ConditionEditor';

const field = { class_name: 'table_field', db_name: 'db', tbl_name: 'sales', field_name: 'units', field_type: 'int32' };
/** A number equal to what the chart 31 has picked. */
const byControl: ConditionData = { ...newConditionData({ id: 1, groupId: 1, field, columnName: 'units', tableName: 'sales' }), controlId: 31, allValues: ['selected_value'] };

function renderEditor(controls: readonly ChartControl[]) {
  const onApply = vi.fn<(condition: ConditionData) => void>();
  const container = createContainer([
    di => di.bindValue(QueryService, { query: vi.fn<QueryService['query']>(), queryAs: vi.fn<QueryService['queryAs']>(), export: vi.fn<QueryService['export']>() })
  ]);
  render(
    <DiProvider container={container}>
      <QueryClientProvider client={new QueryClient()}>
        <ConditionEditor condition={byControl} context={{ controls }} onApply={onApply} onRemove={vi.fn<() => void>()} onCancel={vi.fn<() => void>()} />
      </QueryClientProvider>
    </DiProvider>
  );
  return onApply;
}

const apply = () => userEvent.click(screen.getByRole('button', { name: 'Apply' }));

it('takes a value typed in for the value, once the dashboard has no control left', async () => {
  const onApply = renderEditor([]);
  const input = screen.getByRole('textbox');
  expect(input).toHaveValue('');
  await userEvent.type(input, '12');
  await apply();
  const [applied] = onApply.mock.lastCall ?? [];
  expect(applied).toMatchObject({ subType: 'equal', allValues: ['12'], firstValue: '12' });
  expect(applied).not.toHaveProperty('controlId');
});

it('stays on its control while there is one', async () => {
  const onApply = renderEditor([{ id: 31, title: 'Units', chartType: 'input_filter', infoType: 'Normal', data: { id: 31 } }]);
  expect(screen.getByRole('radio', { name: 'Chart Control' })).toBeChecked();
  await apply();
  expect(onApply).toHaveBeenCalledWith(expect.objectContaining({ controlId: 31, allValues: ['selected_value'] }));
});

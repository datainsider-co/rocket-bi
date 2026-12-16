import type { ReactNode } from 'react';
import { PageHeader } from '@/shared/layout/PageHeader';
import { getWarehouseSection, WarehouseSection } from '../../warehouse.utils';

const SECTION = getWarehouseSection(WarehouseSection.Metrics);

interface MetricFormFrameProps {
  isEditing: boolean;
  actions?: ReactNode;
  children: ReactNode;
}

/** The page around the form, the same while the metric loads. */
export function MetricFormFrame({ isEditing, actions, children }: MetricFormFrameProps) {
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <PageHeader icon={SECTION.icon} title={isEditing ? 'Edit metric' : 'New metric'} actions={actions} />
      {children}
    </div>
  );
}

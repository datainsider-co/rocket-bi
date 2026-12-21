import { CheckOutlined, PlusOutlined, SearchOutlined, SyncOutlined } from '@ant-design/icons';
import { Button, Input } from 'antd';
import { PageHeader } from '@/shared/layout/PageHeader';
import type { DebouncedSearch } from '@/shared/listing/useDebouncedSearch';
import { getWarehouseSection, WarehouseSection } from '../../warehouse.utils';
import type { MetricsAdminControls } from './useMetricsList';

const SECTION = getWarehouseSection(WarehouseSection.Metrics);

interface MetricsHeaderProps {
  search: DebouncedSearch;
  admin: MetricsAdminControls | undefined;
}

/** Search for everyone; Certify for the picked metrics, Rescan and a new metric for admins. */
export function MetricsHeader({ search, admin }: MetricsHeaderProps) {
  const selectedCount = admin?.selection.selectedIds.length ?? 0;
  return (
    <PageHeader
      icon={SECTION.icon}
      title={SECTION.title}
      actions={
        <>
          <Input
            allowClear
            prefix={<SearchOutlined />}
            placeholder="Search metrics"
            aria-label="Search metrics"
            className="w-40 sm:w-60"
            value={search.text}
            onChange={event => search.onChange(event.target.value)}
          />
          {admin && selectedCount > 0 && (
            <Button type="text" icon={<CheckOutlined />} loading={admin.isCertifying} onClick={admin.onCertifySelected}>
              Certify {selectedCount} selected
            </Button>
          )}
          {admin && (
            <>
              <Button type="text" icon={<SyncOutlined />} loading={admin.isScanning} onClick={admin.onScan}>
                Rescan
              </Button>
              <Button type="primary" icon={<PlusOutlined />} aria-label="New metric" onClick={admin.onCreate}>
                Metric
              </Button>
            </>
          )}
        </>
      }
    />
  );
}

import { DeleteOutlined, EditOutlined } from '@ant-design/icons';
import { Breadcrumb, Button, Tag, Typography } from 'antd';
import { Link } from 'react-router';
import type { Metric } from '@/core/semantic/Metric';
import { PageHeader } from '@/shared/layout/PageHeader';
import { getWarehouseSection, METRICS_PATH, WarehouseSection } from '../../warehouse.utils';
import type { MetricDetailActions } from './metricDetail.types';
import { metricTitle } from '../metrics.utils';
import { STATUS_TAGS } from './metricDetail.utils';

const SECTION = getWarehouseSection(WarehouseSection.Metrics);

interface MetricHeaderViewProps {
  metric: Metric;
  isAdmin: boolean;
  actions: MetricDetailActions;
}

/** The way back to the list, the metric's name, code and status, and what admins can do. */
export function MetricHeaderView({ metric, isAdmin, actions }: MetricHeaderViewProps) {
  const title = metricTitle(metric);
  const status = STATUS_TAGS[metric.status];
  return (
    <>
      <Breadcrumb className="mb-2" items={[{ title: <Link to={METRICS_PATH}>All metrics</Link> }, { title }]} />
      <PageHeader
        icon={SECTION.icon}
        title={title}
        trail={
          <span className="flex items-center gap-2">
            <Typography.Text type="secondary">{metric.name}</Typography.Text>
            <Tag color={status.color}>{status.label}</Tag>
          </span>
        }
        actions={
          isAdmin && (
            <>
              {metric.status === 'draft' && (
                <Button type="primary" loading={actions.isCertifying} onClick={actions.onCertify}>
                  Certify
                </Button>
              )}
              <Button type="text" icon={<EditOutlined aria-hidden />} onClick={actions.onEdit}>
                Edit
              </Button>
              <Button danger icon={<DeleteOutlined aria-hidden />} onClick={actions.onDelete}>
                Delete
              </Button>
            </>
          )
        }
      />
    </>
  );
}

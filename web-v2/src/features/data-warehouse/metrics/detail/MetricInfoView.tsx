import { Descriptions, Tag } from 'antd';
import type { Metric } from '@/core/semantic/Metric';
import { formatDateTime } from '@/shared/listing/listing.utils';
import type { MonthValue } from '../value/monthValue.utils';
import { MonthValueView } from '../value/MonthValueView';
import { sameFormulaText } from '../metrics.utils';
import { directionLabel, formatLabel, sourceLabel } from './metricDetail.utils';

const COLUMNS = { xs: 1, sm: 1, md: 2, xl: 3 };

interface MetricInfoViewProps {
  metric: Metric;
  /** What it is worth as it runs now. */
  value: MonthValue;
}

/** What the metric is worth and what is known about it, its definition aside. */
export function MetricInfoView({ metric, value }: MetricInfoViewProps) {
  const sameFormula = sameFormulaText(metric.evidence);
  return (
    <Descriptions
      size="small"
      column={COLUMNS}
      items={[
        { key: 'value', label: 'Value', children: <MonthValueView month={value} format={metric.format} /> },
        { key: 'format', label: 'Format', children: formatLabel(metric.format) },
        { key: 'direction', label: 'Direction', children: directionLabel(metric.direction) },
        {
          key: 'source',
          label: 'Source',
          children: (
            <span>
              <span>{sourceLabel(metric.source)}</span>
              {sameFormula && (
                <>
                  {' · '}
                  <span>{sameFormula}</span>
                </>
              )}
            </span>
          )
        },
        ...(metric.certifiedAt === undefined
          ? []
          : [
              {
                key: 'certified',
                label: 'Certified by',
                children: [metric.certifiedBy, formatDateTime(metric.certifiedAt)].filter(Boolean).join(', ')
              }
            ]),
        {
          key: 'synonyms',
          label: 'Also called',
          children: metric.synonyms.length > 0 ? metric.synonyms.map(synonym => <Tag key={synonym}>{synonym}</Tag>) : '--'
        },
        { key: 'description', label: 'Description', span: 'filled', children: metric.description || '--' }
      ]}
    />
  );
}

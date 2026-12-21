import { Alert, Spin, Typography } from 'antd';
import { MonthValueView } from '../value/MonthValueView';
import { PREVIEW_MONTHS, type PreviewValues } from './metricPreview.utils';
import { PreviewChart } from './PreviewChart';
import { PreviewFigure } from './PreviewFigure';

interface PreviewValuesViewProps {
  values: PreviewValues;
  format?: string;
  /** The values are those of the definition before. */
  isUpdating: boolean;
}

/** The value, beside the running one if there is one, then the months. */
export function PreviewValuesView({ values: { headline, months, error, comparison }, format, isUpdating }: PreviewValuesViewProps) {
  const hasMonths = months?.some(month => month.value !== null);
  return (
    <Spin spinning={isUpdating} description="Updating…">
      <div className="flex flex-col gap-4">
        {comparison ? (
          <dl className="m-0 grid grid-cols-2 gap-4">
            <PreviewFigure title="Running" value={comparison.running} format={format} />
            <PreviewFigure title="After this change" value={headline} format={format} change={comparison.change} />
          </dl>
        ) : (
          <div className="text-2xl font-medium [&_.ant-typography]:text-sm [&_.ant-typography]:font-normal">
            <MonthValueView month={headline} format={format} />
          </div>
        )}
        {error && <Alert type="error" showIcon title={error.message} description={`No value for ${error.labels.join(', ')}`} />}
        {months && hasMonths && <PreviewChart months={months} format={format} />}
        {months && !hasMonths && !error && (
          <Typography.Text type="secondary">{`No data in the last ${PREVIEW_MONTHS} months`}</Typography.Text>
        )}
      </div>
    </Spin>
  );
}

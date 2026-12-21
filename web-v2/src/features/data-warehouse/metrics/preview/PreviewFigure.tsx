import { Typography } from 'antd';
import { MonthValueView } from '../value/MonthValueView';
import type { MonthValue } from '../value/monthValue.utils';
import { changeText } from './metricPreview.utils';

interface PreviewFigureProps {
  title: string;
  value: MonthValue;
  format?: string;
  /** Against the running value: 0.1 for 10% more. */
  change?: number;
}

/** One of the two values compared, under its title: an item of a `<dl>`. Its month goes below when there is no room. */
export function PreviewFigure({ title, value, format, change }: PreviewFigureProps) {
  return (
    <div className="min-w-0">
      <dt>
        <Typography.Text type="secondary">{title}</Typography.Text>
      </dt>
      <dd className="m-0 mt-1">
        <div className="text-xl font-medium [&_.ant-typography]:text-sm [&_.ant-typography]:font-normal [&_.ant-typography]:whitespace-nowrap [&_span]:whitespace-normal">
          <MonthValueView month={value} format={format} />
        </div>
        {change !== undefined && <div>{changeText(change)}</div>}
      </dd>
    </div>
  );
}

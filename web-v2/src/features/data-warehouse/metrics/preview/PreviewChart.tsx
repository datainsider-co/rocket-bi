import { memo, useMemo } from 'react';
import { theme } from 'antd';
import { HighchartsChart } from '@/shared/charts/HighchartsChart';
import type { PreviewMonth } from './metricPreview.utils';
import { previewChartOptions, seriesDescription } from './previewChart.utils';

const CHART_HEIGHT = 180;

interface PreviewChartProps {
  months: readonly PreviewMonth[];
  format?: string;
}

/** A column per month, in the theme's colors. Memoized: the form around it renders on every key typed. */
export const PreviewChart = memo(function PreviewChart({ months, format }: PreviewChartProps) {
  const { token } = theme.useToken();
  const { colorPrimary: column, colorTextSecondary: text, colorBorderSecondary: axis, colorBgElevated: surface } = token;
  const options = useMemo(
    () => previewChartOptions(months, format, { column, text, axis, surface }),
    [months, format, column, text, axis, surface]
  );
  return (
    <figure className="m-0" aria-label={seriesDescription(months, format)}>
      <div aria-hidden>
        <HighchartsChart options={options} height={CHART_HEIGHT} />
      </div>
    </figure>
  );
});

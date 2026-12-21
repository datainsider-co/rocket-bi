import type { ReactNode } from 'react';
import { Typography } from 'antd';

interface FormSectionProps {
  title: string;
  children: ReactNode;
}

/** A titled card of the metric form. */
export function FormSection({ title, children }: FormSectionProps) {
  return (
    <section aria-label={title} className="rounded-lg bg-white px-5 pt-4 pb-1">
      <Typography.Title level={5} className="!mt-0 !mb-3">
        {title}
      </Typography.Title>
      {children}
    </section>
  );
}

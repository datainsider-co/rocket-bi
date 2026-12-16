import type { ReactNode } from 'react';
import { Typography } from 'antd';
import { Link } from 'react-router';

interface PageHeaderProps {
  /** v1 icon font class (`di-icon-*`). */
  icon: string;
  title: string;
  /** Makes the title a link (a section's title leads back to its root). */
  to?: string;
  /** After the title: where the page's item sits (a breadcrumb). */
  trail?: ReactNode;
  /** Buttons on the right (Refresh, Delete, ...). */
  actions?: ReactNode;
}

/**
 * v1 `LayoutHeader`: the page's icon and title (24px medium, the icon 16px before it), a 0.5px line 8px below, actions
 * on the right. 16px under the line, where the content starts.
 */
export function PageHeader({ icon, title, to, trail, actions }: PageHeaderProps) {
  const label = (
    <>
      <i className={`${icon} text-2xl text-(--secondary-text-color)`} />
      <span>{title}</span>
    </>
  );

  return (
    <header className="mb-4 flex min-w-0 shrink-0 flex-wrap items-center gap-x-3 gap-y-2 border-0 border-b-[0.5px] border-solid border-b-[color-mix(in_srgb,var(--text-color)_20%,transparent)] pb-2">
      <Typography.Title level={4} className="!m-0 shrink-0 !text-2xl !leading-[1.4] !font-medium !tracking-[0.2px]">
        {to ? (
          <Link to={to} className="flex items-center gap-4 !text-inherit">
            {label}
          </Link>
        ) : (
          <span className="flex items-center gap-4">{label}</span>
        )}
      </Typography.Title>
      {trail && <div className="min-w-0">{trail}</div>}
      {actions && <div className="ml-auto flex flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}

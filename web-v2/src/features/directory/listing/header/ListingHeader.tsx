import { Breadcrumb, Button } from 'antd';
import { Link } from 'react-router';
import { PageHeader } from '@/shared/layout/PageHeader';
import type { Breadcrumb as Crumb, SectionConfig } from '../../directory.utils';

interface ListingHeaderProps {
  section: SectionConfig;
  breadcrumbs: readonly Crumb[];
  isRefreshing: boolean;
  onRefresh: () => void;
}

/** v1 `LayoutHeader` + `BreadcrumbComponent`: section title linking to its root, folder path, Refresh. */
export function ListingHeader({ section, breadcrumbs, isRefreshing, onRefresh }: ListingHeaderProps) {
  const lastIndex = breadcrumbs.length - 1;

  return (
    <PageHeader
      icon={section.icon}
      title={section.title}
      to={section.path}
      trail={
        breadcrumbs.length > 0 && (
          <Breadcrumb
            className="min-w-0 truncate text-base"
            items={[
              { key: 'root', title: '' },
              ...breadcrumbs.map((crumb, index) => ({
                key: crumb.key,
                title: crumb.to && index < lastIndex ? <Link to={crumb.to}>{crumb.label}</Link> : crumb.label
              }))
            ]}
          />
        )
      }
      actions={
        <Button type="text" icon={<i className="di-icon-reset" />} loading={isRefreshing} onClick={onRefresh}>
          Refresh
        </Button>
      }
    />
  );
}

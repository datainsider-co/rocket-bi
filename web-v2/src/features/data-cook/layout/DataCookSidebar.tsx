import { SideNav } from '@/shared/layout/SideNav';
import { SideNavButton } from '@/shared/layout/SideNavButton';
import { DATA_COOK_SECTIONS, type DataCookSection } from '../dataCook.utils';

interface DataCookSidebarProps {
  active: DataCookSection;
  onNewEtl: () => void;
}

const ITEMS = DATA_COOK_SECTIONS.map(section => ({
  key: section.key,
  icon: section.icon,
  label: section.title,
  to: section.path
}));

/** v1 `DataCook.vue`'s `LayoutSidebar`: "New ETL" and the section links. */
export function DataCookSidebar({ active, onNewEtl }: DataCookSidebarProps) {
  return (
    <SideNav
      label="Data Cook"
      items={ITEMS}
      active={active}
      action={<SideNavButton onClick={onNewEtl}>New ETL</SideNavButton>}
    />
  );
}

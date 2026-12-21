import { SideNav } from '@/shared/layout/SideNav';
import { INGESTION_SECTIONS, type IngestionSection } from '../ingestion.utils';

interface IngestionSidebarProps {
  active: IngestionSection;
}

const ITEMS = INGESTION_SECTIONS.map(section => ({
  key: section.key,
  icon: section.icon,
  label: section.title,
  to: section.path
}));

/** v1 `DataIngestion.vue`'s `LayoutSidebar`: the section links. */
export function IngestionSidebar({ active }: IngestionSidebarProps) {
  return <SideNav label="Data Ingestion" items={ITEMS} active={active} />;
}

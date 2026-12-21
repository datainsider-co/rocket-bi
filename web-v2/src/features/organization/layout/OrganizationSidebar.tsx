import { SideNav } from '@/shared/layout/SideNav';
import type { OrganizationSection, OrganizationSectionConfig } from '../organization.utils';

interface OrganizationSidebarProps {
  sections: readonly OrganizationSectionConfig[];
  active: OrganizationSection | undefined;
}

/** v1 `OrganizationSettings.vue`'s `LayoutSidebar`: the sections the user may open. */
export function OrganizationSidebar({ sections, active }: OrganizationSidebarProps) {
  const items = sections.map(section => ({ key: section.key, icon: section.icon, label: section.title, to: section.path }));
  return <SideNav label="Organization Settings" items={items} active={active} />;
}

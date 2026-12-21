import { Dropdown } from 'antd';
import { SideNav } from '@/shared/layout/SideNav';
import { SideNavButton } from '@/shared/layout/SideNavButton';
import { SECTIONS } from '../directory.utils';
import type { DirectorySection } from '../directory.utils';
import type { CreateKind } from './useCreateItem';

interface DirectorySidebarProps {
  active: DirectorySection;
  onCreate: (kind: CreateKind) => void;
}

const CREATE_ITEMS = [
  { key: 'folder', label: 'Folder', icon: <i className="di-icon-add-folder" /> },
  { key: 'dashboard', label: 'Dashboard', icon: <i className="di-icon-dashboard" /> }
];

const ITEMS = SECTIONS.map(section => ({
  key: section.key,
  icon: section.icon,
  label: section.navLabel,
  to: section.path
}));

/** v1 `LayoutSidebar` of the directory screen: `New` menu and the section links. */
export function DirectorySidebar({ active, onCreate }: DirectorySidebarProps) {
  return (
    <SideNav
      label="Directory"
      items={ITEMS}
      active={active}
      action={
        <Dropdown
          trigger={['click']}
          menu={{ items: CREATE_ITEMS, onClick: ({ key }) => onCreate(key as CreateKind) }}
        >
          <SideNavButton>New</SideNavButton>
        </Dropdown>
      }
    />
  );
}

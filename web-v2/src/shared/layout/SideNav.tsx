import type { ReactNode } from 'react';
import { Layout } from 'antd';
import { Link } from 'react-router';
import './sideNav.css';

export interface SideNavItem {
  readonly key: string;
  /** v1 icon font class (`di-icon-*`). */
  readonly icon: string;
  readonly label: string;
  readonly to: string;
}

interface SideNavProps {
  /** Name of the `nav` landmark. */
  label: string;
  items: readonly SideNavItem[];
  /** Key of the item in use. */
  active: string | undefined;
  /** Above the links: a `SideNavButton`, wrapped or not. */
  action?: ReactNode;
}

/**
 * v1's `LayoutSidebar`: an optional action over the links of a section's pages. A 210px menu and 16px to the page. Below
 * `md` it collapses to nothing, and antd's toggle opens it again.
 */
export function SideNav({ label, items, active, action }: SideNavProps) {
  return (
    <Layout.Sider breakpoint="md" collapsedWidth={0} width={226} theme="light" className="side-nav">
      <div className="side-nav__body">
        {action}
        <nav aria-label={label}>
          <ul className="side-nav__list">
            {items.map(item => (
              <li key={item.key}>
                <Link to={item.to} className="side-nav__item" aria-current={item.key === active ? 'page' : undefined}>
                  <i className={item.icon} />
                  <span>{item.label}</span>
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      </div>
    </Layout.Sider>
  );
}

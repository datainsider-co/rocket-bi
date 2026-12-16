import type { ComponentProps } from 'react';
import { Button } from 'antd';

/**
 * v1's white pill at the top of the side menu ("New", "New ETL"). Takes every prop of antd's `Button`, `ref` included,
 * so a `Dropdown` can wrap it.
 */
export function SideNavButton({ className, icon, children, ...props }: ComponentProps<typeof Button>) {
  return (
    <Button
      {...props}
      icon={icon ?? <i className="di-icon-add" />}
      className={className ? `side-nav-button ${className}` : 'side-nav-button'}
    >
      {children}
    </Button>
  );
}

import { describe, expect, it } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { SideNav, type SideNavItem } from './SideNav';
import { SideNavButton } from './SideNavButton';

const ITEMS: readonly SideNavItem[] = [
  { key: 'etl', icon: 'di-icon-etl', label: 'My ETL', to: '/my-etl' },
  { key: 'trash', icon: 'di-icon-delete', label: 'Trash', to: '/my-etl/trash' }
];

function renderNav(active: string | undefined, action?: React.ReactNode) {
  render(
    <MemoryRouter>
      <SideNav label="Data Cook" items={ITEMS} active={active} action={action} />
    </MemoryRouter>
  );
  return screen.getByRole('navigation', { name: 'Data Cook' });
}

describe('SideNav', () => {
  it('links every item and marks the one in use', () => {
    const nav = renderNav('etl');

    expect(within(nav).getAllByRole('link').map(link => link.textContent)).toEqual(['My ETL', 'Trash']);
    expect(within(nav).getByRole('link', { name: 'My ETL' })).toHaveAttribute('href', '/my-etl');
    expect(within(nav).getByRole('link', { name: 'My ETL' })).toHaveAttribute('aria-current', 'page');
    expect(within(nav).getByRole('link', { name: 'Trash' })).not.toHaveAttribute('aria-current');
  });

  it('marks nothing without an active item', () => {
    const nav = renderNav(undefined);

    for (const link of within(nav).getAllByRole('link')) {
      expect(link).not.toHaveAttribute('aria-current');
    }
  });

  it('puts the action above the links', () => {
    const nav = renderNav('etl', <SideNavButton>New ETL</SideNavButton>);

    const button = screen.getByRole('button', { name: /New ETL/ });
    expect(button.compareDocumentPosition(nav) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});

describe('SideNavButton', () => {
  it('shows the add icon unless given another', () => {
    render(<SideNavButton>New</SideNavButton>);

    expect(screen.getByRole('button', { name: /New/ }).querySelector('.di-icon-add')).not.toBeNull();
  });
});

import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';
import { PageHeader } from './PageHeader';

function renderHeader(props: Partial<Parameters<typeof PageHeader>[0]> = {}) {
  return render(
    <MemoryRouter>
      <PageHeader icon="di-icon-database" title="Databases" {...props} />
    </MemoryRouter>
  );
}

describe('PageHeader', () => {
  it('names the page in a heading', () => {
    renderHeader();

    expect(screen.getByRole('heading', { name: 'Databases' })).toBeInTheDocument();
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
  });

  it('links the title when it has somewhere to go', () => {
    renderHeader({ title: 'My Data', to: '/mydata' });

    expect(within(screen.getByRole('heading', { name: 'My Data' })).getByRole('link')).toHaveAttribute('href', '/mydata');
  });

  it('shows the trail and the actions', () => {
    renderHeader({ trail: <span>All users / Ann</span>, actions: <button>Refresh</button> });

    const banner = screen.getByRole('banner');
    expect(within(banner).getByText('All users / Ann')).toBeInTheDocument();
    expect(within(banner).getByRole('button', { name: 'Refresh' })).toBeInTheDocument();
  });
});

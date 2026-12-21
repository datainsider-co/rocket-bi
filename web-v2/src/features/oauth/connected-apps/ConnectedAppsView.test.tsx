import { describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ConnectedApp } from '@/core/oauth/OAuthService';
import { formatDateTime } from '@/shared/listing/listing.utils';
import { ConnectedAppsView } from './ConnectedAppsView';

const GRANTED = new Date(2026, 9, 29, 7, 30, 0).getTime();
const USED = new Date(2026, 10, 2, 8, 0, 0).getTime();
const APPS: ConnectedApp[] = [
  { clientId: 'c1', clientName: 'Claude Code', grantedAt: GRANTED, lastUsedAt: USED },
  { clientId: 'c2', clientName: 'Cursor', grantedAt: GRANTED }
];

function renderView(apps: ConnectedApp[], onRevoke = vi.fn<(app: ConnectedApp) => void>()) {
  render(<ConnectedAppsView apps={apps} isLoading={false} onRetry={vi.fn<() => void>()} onRevoke={onRevoke} />);
  return onRevoke;
}

describe('ConnectedAppsView', () => {
  it('lists each app with when it was granted and last used', () => {
    renderView(APPS);

    const claude = screen.getByRole('row', { name: /Claude Code/ });
    expect(within(claude).getByText(formatDateTime(GRANTED))).toBeInTheDocument();
    expect(within(claude).getByText(formatDateTime(USED))).toBeInTheDocument();
  });

  it('says "Never used" for an app that was never used', () => {
    renderView(APPS);

    expect(within(screen.getByRole('row', { name: /Cursor/ })).getByText('Never used')).toBeInTheDocument();
    expect(within(screen.getByRole('row', { name: /Claude Code/ })).queryByText('Never used')).not.toBeInTheDocument();
  });

  it('shows an empty message without apps', () => {
    renderView([]);

    expect(screen.getByText('No AI apps are connected to your account.')).toBeInTheDocument();
  });

  it('asks to revoke the app of the clicked row', async () => {
    const onRevoke = renderView(APPS);

    await userEvent.click(within(screen.getByRole('row', { name: /Cursor/ })).getByRole('button', { name: 'Revoke Cursor' }));

    expect(onRevoke).toHaveBeenCalledExactlyOnceWith(APPS[1]);
  });
});

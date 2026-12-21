import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { OAuthConsentView } from './OAuthConsentView';

const CHECK = { clientName: 'Claude Code', redirectUri: 'http://localhost:1/cb', username: 'hello@gmail.com', organizationName: 'Data Insider' };

function setup(props: Partial<Parameters<typeof OAuthConsentView>[0]> = {}) {
  const onAllow = vi.fn<() => void>();
  const onDeny = vi.fn<() => void>();
  render(<OAuthConsentView check={CHECK} isApproving={false} onAllow={onAllow} onDeny={onDeny} {...props} />);
  return { onAllow, onDeny };
}

describe('OAuthConsentView', () => {
  it('names the app, user and organization', () => {
    setup();

    expect(screen.getByText('Claude Code')).toBeInTheDocument();
    expect(screen.getByText('hello@gmail.com')).toBeInTheDocument();
    expect(screen.getByText('Data Insider')).toBeInTheDocument();
    expect(screen.getByRole('heading').textContent).toBe('Claude Code wants to access RocketBI as hello@gmail.com in Data Insider');
  });

  it('names the host the browser returns to and warns that the app is not verified', () => {
    setup({ check: { ...CHECK, redirectUri: 'https://claude.ai/api/mcp/auth_callback' } });

    expect(screen.getByText('claude.ai')).toBeInTheDocument();
    expect(screen.getByText(/You will be returned to/).textContent).toBe('You will be returned to claude.ai');
    expect(screen.getByText('This app is not verified by RocketBI. Only allow it if you started this connection.')).toBeInTheDocument();
  });

  it('offers no choice when the page is inside a frame', () => {
    setup({ isFramed: true });

    expect(screen.getByText(/cannot be used inside another page/)).toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('calls back on Allow and Deny', async () => {
    const { onAllow, onDeny } = setup();

    await userEvent.click(screen.getByRole('button', { name: 'Allow' }));
    await userEvent.click(screen.getByRole('button', { name: 'Deny' }));

    expect(onAllow).toHaveBeenCalledTimes(1);
    expect(onDeny).toHaveBeenCalledTimes(1);
  });

  it('disables both buttons while approving', () => {
    setup({ isApproving: true });

    expect(screen.getByRole('button', { name: /Allow/ })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Deny' })).toBeDisabled();
  });

  it('shows a loading state with no buttons while checking', () => {
    setup({ check: undefined, isChecking: true });

    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('shows only the error, with no buttons, when the request is not valid', () => {
    setup({ check: undefined, errorMessage: 'Unknown client' });

    expect(screen.getByText('Unknown client')).toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });
});

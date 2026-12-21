import { useEffect } from 'react';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { ConfirmProvider, useConfirm, type ConfirmRequest } from './ConfirmContext';

/** Hands the test the provider's `confirm`. */
function renderConfirm() {
  const handle: { confirm?: (request: ConfirmRequest) => void } = {};
  render(
    <ConfirmProvider>
      <Grab onReady={confirm => (handle.confirm = confirm)} />
    </ConfirmProvider>
  );
  return (request: ConfirmRequest) => act(() => handle.confirm?.(request));
}

function Grab({ onReady }: { onReady: (confirm: (request: ConfirmRequest) => void) => void }) {
  const confirm = useConfirm();
  useEffect(() => onReady(confirm), [confirm, onReady]);
  return null;
}

function deleteTable(overrides: Partial<ConfirmRequest> = {}): ConfirmRequest {
  return { title: 'Delete table', message: <b>Delete table sales?</b>, okText: 'Delete', onOk: vi.fn<() => void>(), onCancel: vi.fn<() => void>(), ...overrides };
}

describe('ConfirmProvider', () => {
  it('asks in a dialog named after the question', () => {
    renderConfirm()(deleteTable());

    const dialog = screen.getByRole('dialog', { name: 'Delete table' });
    expect(dialog).toHaveTextContent('Delete table sales?');
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Delete' })).toBeInTheDocument();
  });

  it('works once and stays until the work is done', async () => {
    const user = userEvent.setup();
    let finish = () => undefined as void;
    const onOk = vi.fn<() => Promise<void>>(() => new Promise<void>(resolve => (finish = resolve)));
    renderConfirm()(deleteTable({ onOk }));

    const ok = screen.getByRole('button', { name: 'Delete' });
    await user.click(ok);
    await user.click(ok);
    expect(onOk).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled();

    await user.keyboard('{Escape}');
    expect(screen.getByRole('dialog', { name: 'Delete table' })).toBeInTheDocument();

    await act(async () => finish());
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Delete table' })).not.toBeInTheDocument());
  });

  it('declines on Cancel and on Esc', async () => {
    const user = userEvent.setup();
    const confirm = renderConfirm();

    const byButton = deleteTable();
    confirm(byButton);
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(byButton.onCancel).toHaveBeenCalledTimes(1);
    expect(byButton.onOk).not.toHaveBeenCalled();

    const byKey = deleteTable();
    confirm(byKey);
    await user.keyboard('{Escape}');
    expect(byKey.onCancel).toHaveBeenCalledTimes(1);
    expect(byKey.onOk).not.toHaveBeenCalled();
  });

  it('declines the question a new one replaces', () => {
    const confirm = renderConfirm();
    const first = deleteTable();
    confirm(first);
    confirm({ title: 'Leave without saving?', message: 'Changes will be lost.', okText: 'Leave', onOk: vi.fn<() => void>() });

    expect(first.onCancel).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('dialog', { name: 'Delete table' })).not.toBeInTheDocument();
    expect(screen.getByRole('dialog', { name: 'Leave without saving?' })).toBeInTheDocument();
  });

  it('keeps a question asked while the last one was working', async () => {
    const user = userEvent.setup();
    let finish = () => undefined as void;
    const first = deleteTable({ onOk: () => new Promise<void>(resolve => (finish = resolve)) });
    const confirm = renderConfirm();
    confirm(first);
    await user.click(screen.getByRole('button', { name: 'Delete' }));

    confirm({ title: 'Leave without saving?', message: 'Changes will be lost.', okText: 'Leave', onOk: vi.fn<() => void>() });
    await act(async () => finish());

    expect(screen.getByRole('dialog', { name: 'Leave without saving?' })).toBeInTheDocument();
    expect(first.onCancel).not.toHaveBeenCalled();
  });

  it('opens over other dialogs and out of the dashboard theme', () => {
    renderConfirm()(deleteTable());

    const wrap = screen.getByRole('dialog', { name: 'Delete table' }).closest('.ant-modal-wrap');
    expect(wrap).toHaveStyle({ zIndex: '1500' });
    expect(wrap?.closest('.app-theme')).not.toBeNull();
  });

  it('stays light when the app is in dark mode', () => {
    renderConfirm()(deleteTable());

    // `app-theme--light` keeps v1's light variables over the dark set of `themeVars.css`.
    const wrap = screen.getByRole('dialog', { name: 'Delete table' }).closest('.ant-modal-wrap');
    expect(wrap?.closest('.app-theme--light')).not.toBeNull();
  });

  it('throws outside the provider', () => {
    function Lonely() {
      useConfirm();
      return null;
    }
    // React reports the thrown error on the console as well.
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    expect(() => render(<Lonely />)).toThrow('useConfirm must be used inside ConfirmProvider');
    quiet.mockRestore();
  });
});

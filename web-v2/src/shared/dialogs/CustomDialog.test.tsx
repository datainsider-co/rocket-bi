import { render, screen, waitFor } from '@testing-library/react';
import { ConfigProvider } from 'antd';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { CustomDialog } from './CustomDialog';

type Options = Partial<Pick<Parameters<typeof CustomDialog>[0], 'maskClosable' | 'keyboard' | 'saving' | 'cancelWhileSaving' | 'onOpened'>>;

function renderDialog(options: Options = {}) {
  const onCancel = vi.fn<() => void>();
  // jsdom runs no CSS animation, so antd would never end the opening one.
  render(
    <ConfigProvider theme={{ token: { motion: false } }}>
      <CustomDialog title="Create Database" okText="Create" onOk={vi.fn<() => void>()} onCancel={onCancel} {...options}>
        <input aria-label="Database name" />
      </CustomDialog>
    </ConfigProvider>
  );
  return { onCancel };
}

function clickOutside() {
  const wrap = document.querySelector('.ant-modal-wrap');
  if (!wrap) throw new Error('no modal wrap');
  return userEvent.click(wrap);
}

describe('CustomDialog', () => {
  it('closes on Esc and on a click outside by default', async () => {
    const { onCancel } = renderDialog();
    await userEvent.keyboard('{Escape}');
    await clickOutside();
    expect(onCancel).toHaveBeenCalledTimes(2);
  });

  it('keeps what was typed when it may not be dismissed', async () => {
    const { onCancel } = renderDialog({ maskClosable: false, keyboard: false });
    await userEvent.type(screen.getByRole('textbox', { name: 'Database name' }), 'sales');
    await userEvent.keyboard('{Escape}');
    await clickOutside();
    expect(onCancel).not.toHaveBeenCalled();
    expect(screen.getByRole('textbox', { name: 'Database name' })).toHaveValue('sales');
  });

  it('locks while saving, unless cancelling is allowed', async () => {
    const { onCancel } = renderDialog({ saving: true });
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled();
    await userEvent.keyboard('{Escape}');
    expect(onCancel).not.toHaveBeenCalled();
  });

  it('lets Cancel through while saving when cancelling is allowed', async () => {
    const { onCancel } = renderDialog({ saving: true, cancelWhileSaving: true });
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it('tells when it is open', async () => {
    const onOpened = vi.fn<() => void>();
    renderDialog({ onOpened });
    await waitFor(() => expect(onOpened).toHaveBeenCalledTimes(1));
  });
});

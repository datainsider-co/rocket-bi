import type { ReactNode } from 'react';
import { Button, ConfigProvider, Modal } from 'antd';
import { appTheme } from '@/app/theme/appTheme';
import './dialogs.css';

/** v1's sweetalert backdrop, lighter than the modals'. */
const CONFIRM_STYLES = { mask: { background: 'rgba(0, 0, 0, 0.4)' } };

/** Over every dialog, the Relationship editor's full screen (1100) included. */
const CONFIRM_Z_INDEX = 1500;

/** v1's confirmation was light whatever was around it: the light antd theme and the light variables (`app-theme--light`). */
const LIGHT_THEME = appTheme('light');

interface ConfirmDialogViewProps {
  title: string;
  message: ReactNode;
  okText: string;
  cancelText?: string;
  /** OK is working. */
  busy?: boolean;
  onOk: () => void;
  onCancel: () => void;
}

/**
 * v1's confirmation (`Modals.showConfirmationModal`): a warning sign, the question, and Cancel and OK sharing the width.
 * Always light with the app's accent, in dark mode and over a dashboard of another theme too: v1's sat outside both.
 */
export function ConfirmDialogView({ title, message, okText, cancelText = 'Cancel', busy = false, onOk, onCancel }: ConfirmDialogViewProps) {
  return (
    <ConfigProvider theme={LIGHT_THEME}>
      <Modal
        open
        centered
        width={398}
        zIndex={CONFIRM_Z_INDEX}
        rootClassName="app-theme app-theme--light"
        className="confirm-dialog"
        closable={false}
        footer={null}
        keyboard={!busy}
        mask={{ closable: false }}
        styles={CONFIRM_STYLES}
        onCancel={onCancel}
        title={
          <>
            <div className="confirm-dialog__icon" aria-hidden>
              !
            </div>
            <h2 className="confirm-dialog__title">{title}</h2>
          </>
        }
      >
        <div className="confirm-dialog__message">{message}</div>
        <div className="confirm-dialog__actions">
          <Button disabled={busy} onClick={onCancel}>
            {cancelText}
          </Button>
          <Button type="primary" loading={busy} onClick={onOk}>
            {okText}
          </Button>
        </div>
      </Modal>
    </ConfigProvider>
  );
}

import type { ReactNode } from 'react';
import { Button, Modal } from 'antd';
import './dialogs.css';

/** v1's sweetalert backdrop, lighter than the modals'. */
const CONFIRM_STYLES = { mask: { background: 'rgba(0, 0, 0, 0.4)' } };

/** Over every dialog, the Relationship editor's full screen (1100) included. */
const CONFIRM_Z_INDEX = 1500;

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
 * Always light with the app's accent (`app-theme`), as v1's sat outside the dashboard's theme.
 */
export function ConfirmDialogView({ title, message, okText, cancelText = 'Cancel', busy = false, onOk, onCancel }: ConfirmDialogViewProps) {
  return (
    <Modal
      open
      centered
      width={398}
      zIndex={CONFIRM_Z_INDEX}
      rootClassName="app-theme"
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
  );
}

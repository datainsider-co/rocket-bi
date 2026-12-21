import type { ReactNode } from 'react';
import { Modal } from 'antd';
import './dialogs.css';

interface CustomDialogProps {
  title: ReactNode;
  okText: string;
  cancelText?: string;
  width?: number;
  className?: string;
  okDisabled?: boolean;
  /** OK is working: it spins, and the dialog can't be dismissed unless `cancelWhileSaving`. */
  saving?: boolean;
  /** Cancel, Esc and a click outside still close while saving. */
  cancelWhileSaving?: boolean;
  /** A click outside closes. */
  maskClosable?: boolean;
  /** Esc closes. */
  keyboard?: boolean;
  /** The dialog has opened: the time to focus a field. */
  onOpened?: () => void;
  onOk: () => void;
  onCancel: () => void;
  children: ReactNode;
}

/**
 * v1 `DiCustomModal` without its close button, as the small dialogs use it: a title, the fields, and Cancel and OK
 * sharing the footer. Fields inside take v1's grey input look (`custom-dialog__label` over an antd `Input`).
 */
export function CustomDialog({
  title,
  okText,
  cancelText = 'Cancel',
  width = 500,
  className = '',
  okDisabled = false,
  saving = false,
  cancelWhileSaving = false,
  maskClosable = true,
  keyboard = true,
  onOpened,
  onOk,
  onCancel,
  children
}: CustomDialogProps) {
  const locked = saving && !cancelWhileSaving;
  return (
    <Modal
      open
      centered
      width={width}
      className={`custom-dialog ${className}`}
      title={title}
      closable={false}
      keyboard={keyboard && !locked}
      mask={{ closable: maskClosable && !locked }}
      okText={okText}
      cancelText={cancelText}
      okButtonProps={{ disabled: okDisabled, loading: saving }}
      cancelButtonProps={{ disabled: locked }}
      afterOpenChange={open => open && onOpened?.()}
      onOk={onOk}
      onCancel={onCancel}
    >
      {children}
    </Modal>
  );
}

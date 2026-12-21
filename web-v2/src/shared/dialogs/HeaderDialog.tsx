import type { ReactNode } from 'react';
import { Button, Modal } from 'antd';
import './dialogs.css';

interface HeaderDialogProps {
  title: string;
  /** Under the title; the title is then larger (v1 `AddChartModal`, `SortModal`). */
  subtitle?: string;
  actionName: string;
  width: number;
  /** v1 `EtlModal` is grey around white panels unless `secondary-background-color`. */
  grey?: boolean;
  className?: string;
  disabled?: boolean;
  /** The action is working: it spins, and the dialog can't be dismissed unless `cancelWhileSaving`. */
  saving?: boolean;
  /** Cancel, Esc and a click outside still close while saving. */
  cancelWhileSaving?: boolean;
  /** A click outside closes. */
  maskClosable?: boolean;
  /** Esc closes. */
  keyboard?: boolean;
  /** The dialog has opened: the time to focus a field. */
  onOpened?: () => void;
  onSubmit: () => void;
  onCancel: () => void;
  children: ReactNode;
}

/**
 * v1 `EtlModal`: the title on the left of the header, Cancel and the action on its right, and no footer. On `grey`,
 * the content sits in white `header-dialog__panel`s.
 */
export function HeaderDialog({
  title,
  subtitle,
  actionName,
  width,
  grey = false,
  className = '',
  disabled = false,
  saving = false,
  cancelWhileSaving = false,
  maskClosable = true,
  keyboard = true,
  onOpened,
  onSubmit,
  onCancel,
  children
}: HeaderDialogProps) {
  const locked = saving && !cancelWhileSaving;
  return (
    <Modal
      open
      centered
      width={width}
      className={`header-dialog ${grey ? 'header-dialog--grey' : ''} ${className}`}
      closable={false}
      footer={null}
      keyboard={keyboard && !locked}
      mask={{ closable: maskClosable && !locked }}
      afterOpenChange={open => open && onOpened?.()}
      onCancel={onCancel}
      title={
        <div className="header-dialog__header">
          <div className="header-dialog__titles">
            <div className={subtitle ? 'header-dialog__title header-dialog__title--large' : 'header-dialog__title'}>{title}</div>
            {subtitle && <div className="header-dialog__subtitle">{subtitle}</div>}
          </div>
          <Button className="header-dialog__cancel" disabled={locked} onClick={onCancel}>
            Cancel
          </Button>
          <Button type="primary" className="header-dialog__submit" disabled={disabled} loading={saving} onClick={onSubmit}>
            {actionName}
          </Button>
        </div>
      }
    >
      {children}
    </Modal>
  );
}

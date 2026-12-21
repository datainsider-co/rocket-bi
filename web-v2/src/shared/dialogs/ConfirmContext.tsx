import { createContext, use, useCallback, useRef, useState, type ReactNode } from 'react';
import { ConfirmDialogView } from './ConfirmDialogView';

export interface ConfirmRequest {
  title: string;
  message: ReactNode;
  okText: string;
  /** 'Cancel' unless given; the dashboard says 'No'. */
  cancelText?: string;
  /** The dialog stays, busy, until this settles. */
  onOk: () => void | Promise<unknown>;
  /** Also called when a new question replaces this one. */
  onCancel?: () => void;
}

type Confirm = (request: ConfirmRequest) => void;

const ConfirmContext = createContext<Confirm | null>(null);

/**
 * Asks the app's yes or no questions in v1's confirmation, one at a time. A new question declines the one on screen,
 * unless that one is already working (its yes stands).
 */
export function ConfirmProvider({ children }: { children: ReactNode }) {
  const [request, setRequest] = useState<ConfirmRequest>();
  const [working, setWorking] = useState<ConfirmRequest>();
  // Refs, so `confirm` stays the same function (hooks keep it in effect deps) and reads the question of the moment.
  const shown = useRef<ConfirmRequest>(undefined);
  const workingOn = useRef<ConfirmRequest>(undefined);

  const show = (next: ConfirmRequest | undefined) => {
    shown.current = next;
    setRequest(next);
  };

  const confirm = useCallback<Confirm>(next => {
    const replaced = shown.current;
    shown.current = next;
    setRequest(next);
    if (replaced && replaced !== workingOn.current) replaced.onCancel?.();
  }, []);

  const accept = async () => {
    const asked = shown.current;
    if (!asked || asked === workingOn.current) return;
    workingOn.current = asked;
    setWorking(asked);
    try {
      await asked.onOk();
    } finally {
      if (workingOn.current === asked) workingOn.current = undefined;
      setWorking(current => (current === asked ? undefined : current));
      if (shown.current === asked) show(undefined);
    }
  };
  const decline = () => {
    const asked = shown.current;
    if (!asked || asked === workingOn.current) return;
    show(undefined);
    asked.onCancel?.();
  };

  return (
    <ConfirmContext value={confirm}>
      {children}
      {request && (
        <ConfirmDialogView
          title={request.title}
          message={request.message}
          okText={request.okText}
          cancelText={request.cancelText}
          busy={working === request}
          onOk={() => void accept()}
          onCancel={decline}
        />
      )}
    </ConfirmContext>
  );
}

export function useConfirm(): Confirm {
  const confirm = use(ConfirmContext);
  if (!confirm) throw new Error('useConfirm must be used inside ConfirmProvider');
  return confirm;
}

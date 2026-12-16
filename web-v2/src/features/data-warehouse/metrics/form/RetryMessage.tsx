import { Button } from 'antd';

interface RetryMessageProps {
  message: string;
  /** Without it there is nothing to try again. */
  onRetry?: () => void;
}

/** An error under a field, with a link to try again what the server could not answer. */
export function RetryMessage({ message, onRetry }: RetryMessageProps) {
  return (
    <>
      {message}
      {onRetry && (
        <Button type="link" size="small" className="px-1" onClick={onRetry}>
          Try again
        </Button>
      )}
    </>
  );
}

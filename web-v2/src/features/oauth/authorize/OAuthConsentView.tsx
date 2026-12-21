import { Alert, Button, Spin } from 'antd';
import type { AuthorizeCheck } from '@/core/oauth/OAuthService';
import { redirectHost } from './authorize.utils';

interface OAuthConsentViewProps {
  check: AuthorizeCheck | undefined;
  isChecking?: boolean;
  isApproving: boolean;
  /** The page is inside a frame; then no choice is offered. */
  isFramed?: boolean;
  /** Set when the request cannot be used; then no choice is offered. */
  errorMessage?: string | undefined;
  onAllow: () => void;
  onDeny: () => void;
}

export function OAuthConsentView({
  check,
  isChecking = false,
  isApproving,
  isFramed = false,
  errorMessage,
  onAllow,
  onDeny
}: OAuthConsentViewProps) {
  if (isFramed) {
    return <Alert type="error" showIcon title="For your safety this page cannot be used inside another page. Open it in its own window." />;
  }
  if (errorMessage && !check) return <Alert type="error" showIcon title={errorMessage} />;
  if (!check || isChecking) return <Spin />;

  return (
    <div className="flex flex-col">
      <h2 className="m-0 mb-6 text-[22px] leading-normal font-medium">
        <strong>{check.clientName}</strong> wants to access RocketBI as <strong>{check.username}</strong> in{' '}
        <strong>{check.organizationName}</strong>
      </h2>
      <p className="m-0 mb-2">
        You will be returned to <strong>{redirectHost(check.redirectUri)}</strong>
      </p>
      <Alert
        className="mb-6"
        type="warning"
        showIcon
        title="This app is not verified by RocketBI. Only allow it if you started this connection."
      />
      {errorMessage && <Alert className="mb-4" type="error" showIcon title={errorMessage} />}
      <div className="flex gap-3">
        <Button type="primary" size="large" loading={isApproving} disabled={isApproving} onClick={onAllow}>
          Allow
        </Button>
        <Button size="large" disabled={isApproving} onClick={onDeny}>
          Deny
        </Button>
      </div>
    </div>
  );
}

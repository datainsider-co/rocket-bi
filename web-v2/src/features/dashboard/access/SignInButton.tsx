import { Button } from 'antd';
import { useHref, useLinkClickHandler } from 'react-router';

/** A link that looks like the dialog's other button. It leaves no history entry, as Sign in in the visitor's header. */
export function SignInButton({ to }: { to: string }) {
  return (
    <Button href={useHref(to)} onClick={useLinkClickHandler<HTMLElement>(to, { replace: true })}>
      Sign in
    </Button>
  );
}

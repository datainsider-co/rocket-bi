import { useMemo } from 'react';
import { useSearchParams } from 'react-router';
import { isFramed, parseAuthorizeSearch } from './authorize.utils';
import { OAuthConsentView } from './OAuthConsentView';
import { useOAuthConsent } from './useOAuthConsent';

const navigateAway = (url: string) => window.location.assign(url);

export function OAuthConsentPage() {
  const [searchParams] = useSearchParams();
  const parsed = useMemo(() => parseAuthorizeSearch(searchParams), [searchParams]);
  const { check, isChecking, isApproving, errorMessage, allow, deny } = useOAuthConsent(parsed, navigateAway);
  const framed = useMemo(() => isFramed(window), []);

  return (
    <OAuthConsentView
      check={check}
      isChecking={isChecking}
      isApproving={isApproving}
      isFramed={framed}
      errorMessage={errorMessage}
      onAllow={allow}
      onDeny={deny}
    />
  );
}

import { useMutation, useQuery } from '@tanstack/react-query';
import { useDi } from '@/app/di/DiContext';
import { OAuthService } from '@/core/oauth/OAuthService';
import type { AuthorizeRequest } from '@/core/oauth/OAuthService';
import { denyRedirect, toConsentErrorMessage } from './authorize.utils';

/**
 * Checks the request on mount, then lets the user allow or deny. Leaving for the client goes through `navigate`.
 * Deny goes to the redirect uri `check` returned, so it is never reachable for a request the server rejected.
 */
export function useOAuthConsent(parsed: AuthorizeRequest | { error: string }, navigate: (url: string) => void) {
  const service = useDi(OAuthService);
  const request = 'error' in parsed ? undefined : parsed;

  const check = useQuery({
    queryKey: ['oauth', 'authorize-check', request],
    queryFn: () => service.check(request as AuthorizeRequest),
    enabled: !!request,
    retry: false,
    staleTime: Infinity
  });
  const approve = useMutation({
    mutationFn: (r: AuthorizeRequest) => service.approve(r),
    onSuccess: redirectTo => navigate(redirectTo)
  });

  const failure = 'error' in parsed ? parsed.error : check.error ? toConsentErrorMessage(check.error) : undefined;
  const approveFailure = approve.error ? toConsentErrorMessage(approve.error) : undefined;

  return {
    check: check.data,
    isChecking: !!request && check.isPending,
    errorMessage: failure ?? approveFailure,
    // Stays locked after success: the browser is on its way out.
    isApproving: approve.isPending || approve.isSuccess,
    allow: () => request && approve.mutate(request),
    deny: () => request && check.data && navigate(denyRedirect(check.data.redirectUri, request.state))
  };
}

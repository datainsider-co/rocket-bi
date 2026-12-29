import { useQuery } from '@tanstack/react-query';
import { useDi } from '@/app/di/DiContext';
import { AuthenticationService } from '@/core/auth/AuthenticationService';
import { useShareVisitor } from '@/shared/session/ShareVisitorContext';
import { currentUserQueryOptions } from './currentUserQuery';

/** The logged-in user; none on a share link opened without a login, even when one is still cached. */
export function useCurrentUser() {
  const visitor = useShareVisitor();
  const query = useQuery({ ...currentUserQueryOptions(useDi(AuthenticationService)), enabled: !visitor });
  return visitor ? { ...query, data: undefined } : query;
}

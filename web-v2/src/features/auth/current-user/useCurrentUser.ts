import { useQuery } from '@tanstack/react-query';
import { useDi } from '@/app/di/DiContext';
import { AuthenticationService } from '@/core/auth/AuthenticationService';
import { useShareVisitor } from '@/shared/session/ShareVisitorContext';
import { currentUserQueryOptions } from './currentUserQuery';

/** The logged-in user; not asked for on a share link opened without a login. */
export function useCurrentUser() {
  const visitor = useShareVisitor();
  return useQuery({ ...currentUserQueryOptions(useDi(AuthenticationService)), enabled: !visitor });
}

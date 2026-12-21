import type { ReactNode } from 'react';
import { useCurrentUser } from '@/features/auth/current-user/useCurrentUser';
import { toErrorMessage } from '@/shared/http/errorMessage';
import { ErrorState } from '@/shared/status/ErrorState';
import { Loading } from '@/shared/status/Loading';
import { useIsOrgAdmin } from './useIsOrgAdmin';

interface AdminOnlyProps {
  children: ReactNode;
}

/** A page for organization admins. Waits for the current user before it refuses anyone. */
export function AdminOnly({ children }: AdminOnlyProps) {
  const { data: user, error, refetch } = useCurrentUser();
  const isAdmin = useIsOrgAdmin();

  if (!user) return error ? <ErrorState message={toErrorMessage(error)} onRetry={() => void refetch()} /> : <Loading />;
  return isAdmin ? children : <ErrorState message="You don't have permission to edit metrics" />;
}

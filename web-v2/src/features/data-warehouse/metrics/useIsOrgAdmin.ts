import { useCurrentUser } from '@/features/auth/current-user/useCurrentUser';
import { isOrgAdmin } from './metrics.utils';

/** Whether to offer what only organization admins may do. False until the user is known; to refuse, use `AdminOnly`. */
export function useIsOrgAdmin(): boolean {
  return isOrgAdmin(useCurrentUser().data?.userInfo.roles ?? []);
}

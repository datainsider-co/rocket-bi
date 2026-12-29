import { DirectoryType } from '@/core/directory/Directory';
import type { Directory } from '@/core/directory/Directory';
import { dashboardPath, toIdParam } from '@/shared/routing/idParam';
import { INVALID_SHARE_LINK_MESSAGE, isRefusedLinkError } from '@/shared/session/shareLink';

/**
 * Where a visitor's click on an item of a shared folder goes: the folder's token opens everything inside it. A saved
 * query needs a login, so it has no page here.
 */
export function sharedItemPath(item: Directory, tokenId: string): string | undefined {
  const search = `?token=${encodeURIComponent(tokenId)}`;
  switch (item.directoryType) {
    case DirectoryType.Directory:
      return `/shared/${toIdParam(item.id, item.name)}${search}`;
    case DirectoryType.Dashboard:
      return `${dashboardPath(item.dashboardId, item.name)}${search}`;
    default:
      return undefined;
  }
}

/**
 * What to show in place of the items: a refusal first, as it says the link does not work, then why the items did not
 * load. The folder's own failure costs only its name once there are items.
 */
export function sharedFolderError(listing: { error: Error | null; data: unknown }, folderError: Error | null): Error | undefined {
  const refusal = [listing.error, folderError].find(isRefusedLinkError);
  return refusal ?? listing.error ?? (listing.data === undefined ? folderError : undefined) ?? undefined;
}

/** The link's own message when the server refuses it, any other error as it is. */
export function sharedFolderErrorMessage(error: Error): string {
  return isRefusedLinkError(error) ? INVALID_SHARE_LINK_MESSAGE : error.message;
}

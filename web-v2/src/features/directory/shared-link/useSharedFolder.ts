import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useDi } from '@/app/di/DiContext';
import { DirectoryService } from '@/core/directory/DirectoryService';
import type { DirectorySort } from '@/core/directory/DirectoryService';
import { INVALID_SHARE_LINK_MESSAGE } from '@/shared/session/shareLink';
import { DEFAULT_SORT, toggleSortOrder } from '../directory.utils';
import { sharedFolderItemsQueryOptions, sharedFolderQueryOptions } from '../directoryQueries';
import { sharedFolderError, sharedFolderErrorMessage } from './sharedFolder.utils';

/**
 * The folder a visitor's share link opens: its name and items. Without an id in the URL the link is not valid, and
 * nothing is asked.
 */
export function useSharedFolder(folderId: number | undefined) {
  const service = useDi(DirectoryService);
  const [sort, setSort] = useState<DirectorySort>(DEFAULT_SORT);
  const hasId = folderId !== undefined;
  const folder = useQuery({ ...sharedFolderQueryOptions(service, folderId ?? 0), enabled: hasId });
  const listing = useQuery({ ...sharedFolderItemsQueryOptions(service, folderId ?? 0, sort), enabled: hasId });
  // The server may still list a folder it can no longer find, as an empty one.
  const error = sharedFolderError(listing, folder.error);

  return {
    folderName: folder.data?.name ?? '',
    items: listing.data ?? [],
    isLoading: hasId && listing.isPending,
    isRefreshing: listing.isFetching && !listing.isPending,
    error: hasId ? error && sharedFolderErrorMessage(error) : INVALID_SHARE_LINK_MESSAGE,
    /** Absent when there is nothing to load. */
    refresh: hasId ? () => void Promise.all([folder.refetch(), listing.refetch()]) : undefined,
    sort,
    toggleNameSort: () => setSort(current => ({ field: 'name', order: toggleSortOrder(current.order) }))
  };
}

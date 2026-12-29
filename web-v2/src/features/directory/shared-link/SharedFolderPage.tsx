import { Alert, Button } from 'antd';
import { useNavigate, useParams } from 'react-router';
import type { Directory } from '@/core/directory/Directory';
import { PageHeader } from '@/shared/layout/PageHeader';
import { parseIdParam } from '@/shared/routing/idParam';
import { DirectoryTable } from '../listing/table/DirectoryTable';
import { sharedItemPath } from './sharedFolder.utils';
import { useSharedFolder } from './useSharedFolder';

/**
 * A folder's share link opened without a login: its items, to look at and open. There is no way up from the shared
 * folder; the browser's Back leads out of the folders inside it.
 */
export function SharedFolderPage({ tokenId }: { tokenId: string }) {
  const folder = useSharedFolder(parseIdParam(useParams().name));
  const navigate = useNavigate();

  const open = (item: Directory) => {
    const path = sharedItemPath(item, tokenId);
    if (path) void navigate(path);
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {(folder.folderName || !folder.error) && (
        <PageHeader
          icon="di-icon-share-with-me"
          title={folder.folderName}
          actions={
            <Button type="text" icon={<i className="di-icon-reset" />} loading={folder.isRefreshing} onClick={folder.refresh}>
              Refresh
            </Button>
          }
        />
      )}
      {folder.error ? (
        <Alert
          type="error"
          showIcon
          title={folder.error}
          action={folder.refresh && <Button onClick={folder.refresh}>Retry</Button>}
        />
      ) : (
        <DirectoryTable
          items={folder.items}
          isLoading={folder.isLoading}
          nameOrder={folder.sort.order}
          onToggleNameSort={folder.toggleNameSort}
          onOpen={open}
          canOpen={item => sharedItemPath(item, tokenId) !== undefined}
          emptyText="This folder is empty"
        />
      )}
    </div>
  );
}

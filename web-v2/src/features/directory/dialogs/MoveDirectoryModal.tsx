import { Alert, Button, List, Modal, Typography } from 'antd';
import type { Directory } from '@/core/directory/Directory';
import { NewFolderForm } from './NewFolderForm';
import { useFolderPicker } from './useFolderPicker';
import { useNewFolder } from './useNewFolder';

interface MoveDirectoryModalProps {
  directory: Directory;
  /** What happens to `directory` in the picked folder: `Move` by default, `Copy` for a copy. */
  verb?: string;
  /** The picked folder; its name is `My Data` for the root. */
  onSelect: (toParentId: number, folderName: string) => void;
  onCancel: () => void;
}

/**
 * Picks the folder to move or copy `directory` into (v1 `MyDataPickDirectory`). Mount it only while picking, so each
 * time starts at My Data.
 */
export function MoveDirectoryModal({ directory, verb = 'Move', onSelect, onCancel }: MoveDirectoryModalProps) {
  const picker = useFolderPicker(directory.id);
  const newFolder = useNewFolder({ parentId: picker.current.id, onCreated: picker.open });

  return (
    <Modal
      open
      title={`${verb} "${directory.name}" to`}
      onCancel={onCancel}
      footer={[
        <Button key="new" className="float-left" disabled={newFolder.isOpen} icon={<i className="di-icon-add-folder" />} onClick={newFolder.open}>
          New folder
        </Button>,
        <Button key="cancel" onClick={onCancel}>
          Cancel
        </Button>,
        <Button key="select" type="primary" disabled={newFolder.isOpen} onClick={() => onSelect(picker.current.id, picker.current.name)}>
          Select
        </Button>
      ]}
    >
      {newFolder.isOpen ? (
        <NewFolderForm
          parentName={picker.current.name}
          isSubmitting={newFolder.isSubmitting}
          error={newFolder.error}
          onSubmit={newFolder.submit}
          onCancel={newFolder.close}
        />
      ) : (
        <>
          <div className="mb-2 flex items-center gap-2">
            {picker.canGoBack && (
              <Button type="text" size="small" aria-label="Back" icon={<i className="di-icon-arrow-left" />} onClick={picker.back} />
            )}
            <Typography.Text strong>{picker.current.name}</Typography.Text>
          </div>
          {picker.error ? (
            <Alert type="error" showIcon title={picker.error} />
          ) : (
            <List<Directory>
              className="max-h-[236px] overflow-auto"
              bordered
              size="small"
              loading={picker.isLoading}
              dataSource={picker.folders}
              locale={{ emptyText: 'No folders' }}
              renderItem={folder => (
                <List.Item className="cursor-pointer" onClick={() => picker.open(folder)}>
                  <span className="flex items-center gap-2">
                    <img src="/directory/directory.svg" alt="" width={18} height={18} />
                    {folder.name}
                  </span>
                </List.Item>
              )}
            />
          )}
        </>
      )}
    </Modal>
  );
}

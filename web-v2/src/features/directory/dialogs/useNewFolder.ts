import { useRef, useState } from 'react';
import type { Directory } from '@/core/directory/Directory';
import { useDirectoryMutations } from '../useDirectoryMutations';

interface UseNewFolderOptions {
  parentId: number;
  onCreated: (folder: Directory) => void;
}

/** Creates a folder from inside a folder picker (v1 `MoveFile`'s new folder screen). */
export function useNewFolder({ parentId, onCreated }: UseNewFolderOptions) {
  const { createFolder } = useDirectoryMutations();
  const [isOpen, setIsOpen] = useState(false);
  // `isPending` only shows on the next render, too late to stop a second press.
  const isSending = useRef(false);

  return {
    isOpen,
    open: () => {
      createFolder.reset();
      setIsOpen(true);
    },
    close: () => setIsOpen(false),
    submit: (name: string) => {
      if (isSending.current) return;
      isSending.current = true;
      createFolder.mutate(
        { name, parentId },
        {
          onSuccess: folder => {
            setIsOpen(false);
            onCreated(folder);
          },
          onSettled: () => {
            isSending.current = false;
          }
        }
      );
    },
    isSubmitting: createFolder.isPending,
    error: createFolder.error?.message
  };
}

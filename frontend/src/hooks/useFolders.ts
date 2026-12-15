import { useMutation, useQueryClient, useQuery } from '@tanstack/react-query';
import {
  fetchFoldersFromBackend,
  createFolderOnBackend,
  updateFolderOnBackend,
  deleteFolderOnBackend,
} from '@/services/catalogApi';
import type { MatrixFolder } from '@/types/matrix';
import { useMatrixStore } from '@/store/useMatrixStore';
import { getDescendantFolderIds } from '@/utils/folderTree';
import { CATALOG_QUERY_KEY, FOLDERS_QUERY_KEY, reportMutationError } from './catalogCache';

export function useFoldersQuery() {
  return useQuery({
    queryKey: FOLDERS_QUERY_KEY,
    queryFn: fetchFoldersFromBackend,
    retry: 1,
  });
}

export function useCreateFolderMutation() {
  const queryClient = useQueryClient();
  const setUiError = useMatrixStore((s) => s.setUiError);
  const setFolderExpanded = useMatrixStore((s) => s.setFolderExpanded);

  return useMutation({
    mutationFn: async ({ name, parentId }: { name: string; parentId?: string | null }) => {
      setUiError(null);
      return await createFolderOnBackend(name, parentId);
    },
    onSuccess: (newFolder: MatrixFolder) => {
      queryClient.setQueryData<MatrixFolder[]>(FOLDERS_QUERY_KEY, (old = []) => [...old, newFolder]);
      if (newFolder.parentId) {
        setFolderExpanded(newFolder.parentId, true);
      }
    },
    onError: (err: Error) => {
      reportMutationError(queryClient, err);
    },
  });
}

export function useUpdateFolderMutation() {
  const queryClient = useQueryClient();
  const setUiError = useMatrixStore((s) => s.setUiError);

  return useMutation({
    mutationFn: async ({
      id,
      name,
      parentId,
      order,
    }: {
      id: string;
      name?: string;
      parentId?: string | null;
      order?: number;
    }) => {
      setUiError(null);
      return await updateFolderOnBackend(id, { name, parentId, order });
    },
    onSuccess: (updatedFolder: MatrixFolder) => {
      queryClient.setQueryData<MatrixFolder[]>(FOLDERS_QUERY_KEY, (old = []) =>
        old.map((f) => (f.id === updatedFolder.id ? updatedFolder : f))
      );
    },
    onError: (err: Error) => {
      reportMutationError(queryClient, err);
    },
  });
}

export function useDeleteFolderMutation() {
  const queryClient = useQueryClient();
  const setUiError = useMatrixStore((s) => s.setUiError);
  const activeFolderId = useMatrixStore((s) => s.activeFolderId);
  const setActiveFolderId = useMatrixStore((s) => s.setActiveFolderId);

  return useMutation({
    mutationFn: async ({
      id,
      deleteContents,
      versions,
    }: {
      id: string;
      deleteContents?: boolean;
      versions: Record<string, number>;
    }) => {
      setUiError(null);
      const { edits, draftSheets, draftFolderId } = useMatrixStore.getState();
      const folders = queryClient.getQueryData<MatrixFolder[]>(FOLDERS_QUERY_KEY) ?? [];
      const affected = new Set([id, ...(deleteContents ? getDescendantFolderIds(folders, id) : [])]);
      if (
        (draftSheets.length && draftFolderId && affected.has(draftFolderId)) ||
        Object.values(edits).some((s) => s.folderId && affected.has(s.folderId))
      ) {
        throw new Error('Сохраните изменения в этой папке перед удалением');
      }
      return deleteFolderOnBackend(id, versions, deleteContents);
    },
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({ queryKey: FOLDERS_QUERY_KEY });
      queryClient.invalidateQueries({ queryKey: CATALOG_QUERY_KEY });
      const folders = queryClient.getQueryData<MatrixFolder[]>(FOLDERS_QUERY_KEY) ?? [];
      if (
        activeFolderId === variables.id ||
        (variables.deleteContents &&
          activeFolderId &&
          getDescendantFolderIds(folders, variables.id).includes(activeFolderId))
      ) {
        setActiveFolderId('ALL');
      }
    },
    onError: (err: Error) => {
      reportMutationError(queryClient, err);
    },
  });
}

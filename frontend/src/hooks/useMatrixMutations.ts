import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { ParsedMatrixSheet, SavedMatrixSystem } from '@/types/matrix';
import {
  deleteSystemFromBackend,
  saveSystemToBackend,
  moveSystemOnBackend,
  normalizeMatrix,
} from '@/services/catalogApi';
import { useMatrixStore } from '@/store/useMatrixStore';
import { CATALOG_QUERY_KEY, cacheMatrix, reportMutationError } from './catalogCache';
function removeEdit(id: string) {
  const edits = { ...useMatrixStore.getState().edits };
  delete edits[id];
  useMatrixStore.setState({ edits });
}

export function useMoveSystemMutation() {
  const queryClient = useQueryClient();
  const setUiError = useMatrixStore((s) => s.setUiError);

  return useMutation({
    mutationFn: async ({
      systemId,
      version,
      folderId,
    }: {
      systemId: string;
      version: number;
      folderId: string | null;
    }) => {
      setUiError(null);
      if (useMatrixStore.getState().edits[systemId])
        throw new Error('Сохраните изменения матрицы перед перемещением');
      return await moveSystemOnBackend(systemId, version, folderId);
    },
    onSuccess: async (updatedSys: SavedMatrixSystem) => {
      await queryClient.cancelQueries({ queryKey: CATALOG_QUERY_KEY });
      cacheMatrix(queryClient, normalizeMatrix(updatedSys));
    },
    onError: (err: Error) => {
      reportMutationError(queryClient, err);
    },
  });
}

export function useSaveSystemMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: {
      name: string;
      sheets: ParsedMatrixSheet[];
      folderId?: string | null;
      id?: string;
      version?: number;
      draftGeneration?: number;
    }) => {
      useMatrixStore.getState().setUiError(null);
      return saveSystemToBackend(input.name, input.sheets, input.folderId, input.id, input.version);
    },
    onSuccess: async (saved, input) => {
      await queryClient.cancelQueries({ queryKey: CATALOG_QUERY_KEY });
      cacheMatrix(queryClient, saved);
      const state = useMatrixStore.getState();
      if (input.id) {
        const edit = state.edits[input.id];
        if (edit?.sheets === input.sheets) removeEdit(input.id);
        else if (edit)
          useMatrixStore.setState({
            edits: { ...state.edits, [input.id]: { ...edit, version: saved.version } },
          });
      } else if (state.draftGeneration === input.draftGeneration && state.draftSheets.length) {
        // Пока POST выполнялся, пользователь мог продолжить редактирование.
        if (state.draftSheets !== input.sheets || state.draftFolderId !== input.folderId) {
          const sheets = state.draftSheets.map((sheet) => ({
            ...sheet,
            rows: sheet.rows.map((row) => ({
              ...row,
              __systemId: saved.id,
              __systemName: state.draftName,
              __id: saved.id + '_' + row.__id,
            })),
          }));
          useMatrixStore.setState({
            edits: {
              ...state.edits,
              [saved.id]: {
                ...saved,
                name: state.draftName,
                folderId: state.draftFolderId,
                sheets,
              },
            },
          });
        }
        state.clearDraft();
        if (state.activeSystemId === 'DRAFT') state.selectSystem(saved.id);
      }
      await queryClient.invalidateQueries({ queryKey: CATALOG_QUERY_KEY });
    },
    onError: (err: Error) => reportMutationError(queryClient, err),
  });
}

export function useDeleteSystemMutation() {
  const queryClient = useQueryClient();
  const selectSystem = useMatrixStore((s) => s.selectSystem);
  const setUiError = useMatrixStore((s) => s.setUiError);

  return useMutation({
    mutationFn: async ({ id, version }: Pick<SavedMatrixSystem, 'id' | 'version'>) => {
      setUiError(null);
      if (useMatrixStore.getState().edits[id]) throw new Error('Сохраните изменения перед удалением');
      await deleteSystemFromBackend(id, version);
      return id;
    },
    onSuccess: async (deletedId) => {
      await queryClient.cancelQueries({ queryKey: CATALOG_QUERY_KEY });
      queryClient.setQueryData<SavedMatrixSystem[]>(CATALOG_QUERY_KEY, (old = []) =>
        old.filter((sys) => sys.id !== deletedId)
      );
      queryClient.removeQueries({ queryKey: ['matrix', deletedId] });
      if (useMatrixStore.getState().activeSystemId === deletedId) selectSystem('ALL');
    },
    onError: (err: Error) => {
      reportMutationError(queryClient, err);
    },
  });
}

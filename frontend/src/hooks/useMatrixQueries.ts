import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  fetchCatalogFromBackend,
  saveSystemToBackend,
  deleteSystemFromBackend,
  fetchFoldersFromBackend,
  createFolderOnBackend,
  updateFolderOnBackend,
  deleteFolderOnBackend,
  moveSystemOnBackend,
  checkRuleOnBackend,
} from '@/services/networkTester';
import { recomputeRowMeta, detectColumnSemanticRole } from '@/services/excelParser';
import { useMatrixStore } from '@/store/useMatrixStore';
import type {
  DynamicMatrixRow,
  MatrixFolder,
  ParsedMatrixSheet,
  SavedMatrixSystem,
  DetectedColumn,
} from '@/types/matrix';

import { getDescendantFolderIds } from '@/utils/folderTree';
import { resetCheck, ruleKey, withMeta } from '@/utils/rowState';

export const CATALOG_QUERY_KEY = ['matrix-catalog'] as const;
export const FOLDERS_QUERY_KEY = ['matrix-folders'] as const;

type Client = ReturnType<typeof useQueryClient>;

function removeEdit(id: string) {
  const edits = { ...useMatrixStore.getState().edits };
  delete edits[id];
  useMatrixStore.setState({ edits });
}

function updateSystem(client: Client, id: string, transform: (sys: SavedMatrixSystem) => SavedMatrixSystem, editing: boolean) {
  const { edits } = useMatrixStore.getState();
  const current = edits[id] ?? client.getQueryData<SavedMatrixSystem[]>(CATALOG_QUERY_KEY)?.find(s => s.id === id);
  if (!current) return;
  const next = transform(current);
  if (next === current) return;
  if (editing || edits[id]) {
    useMatrixStore.setState({ edits: { ...edits, [id]: next } });
  } else {
    client.setQueryData<SavedMatrixSystem[]>(CATALOG_QUERY_KEY, old =>
      old?.map(s => s.id === id ? next : s));
  }
}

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
      queryClient.setQueryData<MatrixFolder[]>(FOLDERS_QUERY_KEY, (old = []) => [
        ...old,
        newFolder,
      ]);
      if (newFolder.parentId) {
        setFolderExpanded(newFolder.parentId, true);
      }
    },
    onError: (err: Error) => {
      setUiError(err.message);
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
      setUiError(err.message);
    },
  });
}

export function useDeleteFolderMutation() {
  const queryClient = useQueryClient();
  const setUiError = useMatrixStore((s) => s.setUiError);
  const activeFolderId = useMatrixStore((s) => s.activeFolderId);
  const setActiveFolderId = useMatrixStore((s) => s.setActiveFolderId);

  return useMutation({
    mutationFn: async ({ id, deleteContents }: { id: string; deleteContents?: boolean }) => {
      setUiError(null);
      const { edits, draftSheets, draftFolderId } = useMatrixStore.getState();
      const folders = queryClient.getQueryData<MatrixFolder[]>(FOLDERS_QUERY_KEY) ?? [];
      const affected = new Set([id, ...(deleteContents ? getDescendantFolderIds(folders, id) : [])]);
      if ((draftSheets.length && draftFolderId && affected.has(draftFolderId)) ||
          Object.values(edits).some(s => s.folderId && affected.has(s.folderId))) {
        throw new Error('Сохраните изменения в этой папке перед удалением');
      }
      return await deleteFolderOnBackend(id, deleteContents);
    },
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({ queryKey: FOLDERS_QUERY_KEY });
      queryClient.invalidateQueries({ queryKey: CATALOG_QUERY_KEY });
      const folders = queryClient.getQueryData<MatrixFolder[]>(FOLDERS_QUERY_KEY) ?? [];
      if (activeFolderId === variables.id || (variables.deleteContents && activeFolderId &&
          getDescendantFolderIds(folders, variables.id).includes(activeFolderId))) {
        setActiveFolderId('ALL');
      }
    },
    onError: (err: Error) => {
      setUiError(err.message);
    },
  });
}

export function useMoveSystemMutation() {
  const queryClient = useQueryClient();
  const setUiError = useMatrixStore((s) => s.setUiError);

  return useMutation({
    mutationFn: async ({
      systemId,
      folderId,
    }: {
      systemId: string;
      folderId: string | null;
    }) => {
      setUiError(null);
      if (useMatrixStore.getState().edits[systemId])
        throw new Error('Сохраните изменения матрицы перед перемещением');
      return await moveSystemOnBackend(systemId, folderId);
    },
    onSuccess: (updatedSys: SavedMatrixSystem) => {
      queryClient.setQueryData<SavedMatrixSystem[]>(CATALOG_QUERY_KEY, (old = []) =>
        old.map((s) => (s.id === updatedSys.id ? updatedSys : s))
      );
    },
    onError: (err: Error) => {
      setUiError(err.message);
    },
  });
}

export function useCatalogQuery() {
  const edits = useMatrixStore(s => s.edits);
  return useQuery({
    queryKey: CATALOG_QUERY_KEY,
    queryFn: fetchCatalogFromBackend,
    retry: 1,
    select: systems => {
      const shown = systems.map(system => edits[system.id] ?? system);
      for (const edit of Object.values(edits)) {
        if (!systems.some(system => system.id === edit.id)) shown.push(edit);
      }
      return shown;
    },
  });
}

export function useSaveSystemMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: {
      name: string; sheets: ParsedMatrixSheet[]; folderId?: string | null;
      id?: string; version?: number;
    }) => {
      useMatrixStore.getState().setUiError(null);
      return saveSystemToBackend(input.name, input.sheets, input.folderId, input.id, input.version);
    },
    onSuccess: async (saved, input) => {
      await queryClient.cancelQueries({ queryKey: CATALOG_QUERY_KEY });
      queryClient.setQueryData<SavedMatrixSystem[]>(CATALOG_QUERY_KEY, (old = []) =>
        [...old.filter(s => s.id !== saved.id), saved]);
      const state = useMatrixStore.getState();
      if (input.id) {
        const edit = state.edits[input.id];
        if (edit?.sheets === input.sheets) removeEdit(input.id);
        else if (edit) useMatrixStore.setState({
          edits: { ...state.edits, [input.id]: { ...edit, version: saved.version } },
        });
      } else if (state.draftSheets === input.sheets && state.draftFolderId === input.folderId) {
        state.clearDraft();
        if (state.activeSystemId === 'DRAFT') state.selectSystem(saved.id);
      }
      await queryClient.invalidateQueries({ queryKey: CATALOG_QUERY_KEY });
    },
    onError: (err: Error) => useMatrixStore.getState().setUiError(err.message),
  });
}

export function useDeleteSystemMutation() {
  const queryClient = useQueryClient();
  const selectSystem = useMatrixStore((s) => s.selectSystem);
  const setUiError = useMatrixStore((s) => s.setUiError);

  return useMutation({
    mutationFn: async (id: string) => {
      setUiError(null);
      if (useMatrixStore.getState().edits[id]) throw new Error('Сохраните изменения перед удалением');
      await deleteSystemFromBackend(id);
      return id;
    },
    onSuccess: (deletedId) => {
      queryClient.setQueryData<SavedMatrixSystem[]>(CATALOG_QUERY_KEY, (old = []) =>
        old.filter((sys) => sys.id !== deletedId)
      );
      selectSystem('ALL');
    },
    onError: (err: Error) => {
      setUiError(err.message);
    },
  });
}

type RowUpdater = (row: DynamicMatrixRow, columns: DetectedColumn[]) => DynamicMatrixRow;

function updateRow(client: Client, row: DynamicMatrixRow, change: RowUpdater, editing = false) {
  const state = useMatrixStore.getState();
  if (!row.__systemId || row.__systemId === 'DRAFT') {
    const sheet = state.draftSheets.find(sh => sh.rows.some(r => r.__id === row.__id));
    if (sheet) state.updateDraftRow(row.__id, current => change(current, sheet.columns));
    return;
  }
  updateSystem(client, row.__systemId, sys => {
    const index = sys.sheets.findIndex(sh => sh.sheetName === row.__sheetName);
    const sheet = sys.sheets[index];
    if (!sheet) return sys;
    const pos = sheet.rows.findIndex(r => r.__id === row.__id);
    if (pos < 0) return sys;
    const updated = change(sheet.rows[pos], sheet.columns);
    if (updated === sheet.rows[pos]) return sys;
    const rows = [...sheet.rows];
    rows[pos] = updated;
    const sheets = [...sys.sheets];
    sheets[index] = { ...sheet, rows };
    return { ...sys, sheets };
  }, editing);
}

export function useMatrixEditorActions() {
  const client = useQueryClient();
  const store = useMatrixStore();
  function editSheet(id: string, name: string, change: (sheet: ParsedMatrixSheet) => ParsedMatrixSheet) {
    updateSystem(client, id, sys => ({
      ...sys, sheets: sys.sheets.map(sheet => sheet.sheetName === name ? change(sheet) : sheet),
    }), true);
  }

  function updateCellValue(row: DynamicMatrixRow, key: string, value: string) {
    updateRow(client, row, (current, columns) => {
      const rawValues = { ...current.rawValues, [key]: value };
      return { ...withMeta(current, recomputeRowMeta(rawValues, columns)), rawValues };
    }, true);
  }

  function addRowToGroup(id: string | undefined, name: string) {
    if (!id || id === 'DRAFT') return store.addDraftRow(name);
    editSheet(id, name, sheet => {
      const rawValues = Object.fromEntries(sheet.columns.map(c => [c.key, '']));
      const meta = recomputeRowMeta(rawValues, sheet.columns);
      const row: DynamicMatrixRow = {
        __id: `${id}_${name}_new_${Date.now()}`, __rowNumber: sheet.rows.length + 1,
        __systemId: id, __systemName: sheet.rows[0]?.__systemName, __sheetName: name,
        rawValues, meta, checkStatus: 'untestable',
      };
      return { ...sheet, rows: [...sheet.rows, row] };
    });
  }

  function deleteRowFromGroup(row: DynamicMatrixRow) {
    if (!row.__systemId || row.__systemId === 'DRAFT') return store.deleteDraftRow(row.__id);
    editSheet(row.__systemId, row.__sheetName!, sheet => ({
      ...sheet, rows: sheet.rows.filter(r => r.__id !== row.__id)
        .map((r, i) => ({ ...r, __rowNumber: i + 1 })),
    }));
  }

  function editColumns(id: string, name: string, change: (cols: DetectedColumn[]) => DetectedColumn[]) {
    editSheet(id, name, sheet => {
      const columns = change(sheet.columns);
      const rows = sheet.rows.map(row => {
        const rawValues = Object.fromEntries(columns.map(c => [c.key, row.rawValues[c.key] ?? '']));
        return { ...withMeta(row, recomputeRowMeta(rawValues, columns)), rawValues };
      });
      return { ...sheet, columns, rows };
    });
  }

  function addColumnToGroup(id: string | undefined, name: string, title: string) {
    if (!id || id === 'DRAFT') return store.addDraftColumn(title);
    editColumns(id, name, cols => [...cols, {
      key: 'col_' + Date.now(), headerTitle: title.trim(), semanticRole: detectColumnSemanticRole(title),
    }]);
  }

  function deleteColumnFromGroup(id: string | undefined, name: string, key: string) {
    if (!id || id === 'DRAFT') return store.deleteDraftColumn(key);
    editColumns(id, name, cols => cols.length > 1 ? cols.filter(c => c.key !== key) : cols);
  }

  function renameColumnInGroup(id: string | undefined, name: string, key: string, title: string) {
    if (!id || id === 'DRAFT') return store.renameDraftColumn(key, title);
    editColumns(id, name, cols => cols.map(c => c.key === key ? {
      ...c, headerTitle: title.trim(), semanticRole: detectColumnSemanticRole(title),
    } : c));
  }

  return { updateCellValue, addRowToGroup, deleteRowFromGroup, addColumnToGroup,
    deleteColumnFromGroup, renameColumnInGroup };
}

let requestSequence = 0;

export function useCheckRowMutation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (row: DynamicMatrixRow) => {
      useMatrixStore.getState().setUiError(null);

      const request = ++requestSequence;
      const key = ruleKey(row.meta);
      let started = false;
      updateRow(queryClient, row, current => {
        if (ruleKey(current.meta) !== key) return current;
        started = true;
        return { ...resetCheck(current), checkStatus: 'checking', checkRequest: request };
      });
      if (!started) return;
      const finish = (changes: Partial<DynamicMatrixRow>) =>
        updateRow(queryClient, row, current =>
          current.checkRequest === request && ruleKey(current.meta) === key
            ? { ...current, ...changes, checkRequest: undefined }
            : current);

      try {
        const result = await checkRuleOnBackend(row);
        const checkedAt = result.checkedAt || new Date().toLocaleTimeString();

        finish({
          checkStatus: result.status,
          checkMode: result.mode,
          socketResults: result.socketResults,
          checkLog: result.log,
          errorMessage: undefined,
          lastCheckedAt: checkedAt,
        });

        return result;
      } catch (err: any) {
        const errorMsg = err?.message || 'Неизвестная ошибка при проверке правила';
        const checkedAt = new Date().toLocaleTimeString();

        finish({
          checkStatus: 'error',
          socketResults: [],
          errorMessage: errorMsg,
          checkLog: `[${checkedAt}] ОШИБКА ВЫПОЛНЕНИЯ ЗАПРОСА\n${errorMsg}`,
          lastCheckedAt: checkedAt,
        });

        useMatrixStore.getState().setUiError(errorMsg);
        throw err;
      }
    },
  });
}

export function useCheckBatchMutation() {
  const { mutateAsync: checkSingleRow } = useCheckRowMutation();

  return useMutation({
    mutationFn: async (rows: DynamicMatrixRow[]) => {
      const testable = rows.filter((r) => r.meta.isTestable);
      for (let i = 0; i < testable.length; i += 4) {
        const batch = testable.slice(i, i + 4);
        await Promise.allSettled(batch.map((r) => checkSingleRow(r)));
      }
    },
  });
}
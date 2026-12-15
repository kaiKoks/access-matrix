import { useQueryClient, type QueryClient } from '@tanstack/react-query';
import type {
  DynamicMatrixRow,
  DetectedColumn,
  ParsedMatrixSheet,
  SavedMatrixSystem,
} from '@/types/matrix';
import { recomputeRowMeta, detectColumnSemanticRole } from '@/services/excelParser';
import { useMatrixStore } from '@/store/useMatrixStore';
import { withMeta } from '@/utils/rowState';
import { CATALOG_QUERY_KEY, matrixKey } from './catalogCache';

function updateSystem(
  client: QueryClient,
  id: string,
  transform: (sys: SavedMatrixSystem) => SavedMatrixSystem,
  editing: boolean
) {
  const { edits, draftName, draftSheets, draftFolderId } = useMatrixStore.getState();
  if (id === 'DRAFT') {
    const next = transform({
      id,
      name: draftName,
      folderId: draftFolderId,
      sheets: draftSheets,
      version: 0,
      updatedAt: '',
    });
    if (next.sheets !== draftSheets) useMatrixStore.setState({ draftSheets: next.sheets });
    return;
  }
  const meta = client.getQueryData<SavedMatrixSystem[]>(CATALOG_QUERY_KEY)?.find((s) => s.id === id);
  const current =
    edits[id] ?? (meta && client.getQueryData<SavedMatrixSystem>(matrixKey(id, meta.version)));
  if (!current) return;
  const next = transform(current);
  if (next === current) return;
  if (editing || edits[id]) {
    useMatrixStore.setState({ edits: { ...edits, [id]: next } });
  } else {
    client.setQueryData(matrixKey(id, current.version), next);
  }
}

type RowUpdater = (row: DynamicMatrixRow, columns: DetectedColumn[]) => DynamicMatrixRow;

export function updateRow(
  client: QueryClient,
  row: DynamicMatrixRow,
  change: RowUpdater,
  editing = false
) {
  updateSystem(
    client,
    row.__systemId ?? 'DRAFT',
    (sys) => {
      const index = sys.sheets.findIndex((sh) => sh.sheetName === row.__sheetName);
      const sheet = sys.sheets[index];
      if (!sheet) return sys;
      const hint = row.__rowNumber - 1;
      const pos =
        sheet.rows[hint]?.__id === row.__id ? hint : sheet.rows.findIndex((r) => r.__id === row.__id);
      if (pos < 0) return sys;
      const updated = change(sheet.rows[pos], sheet.columns);
      if (updated === sheet.rows[pos]) return sys;
      const rows = [...sheet.rows];
      rows[pos] = updated;
      const sheets = [...sys.sheets];
      sheets[index] = { ...sheet, rows };
      return { ...sys, sheets };
    },
    editing
  );
}

export function useMatrixEditorActions() {
  const client = useQueryClient();
  function editSheet(id: string, name: string, change: (sheet: ParsedMatrixSheet) => ParsedMatrixSheet) {
    updateSystem(
      client,
      id,
      (sys) => ({
        ...sys,
        sheets: sys.sheets.map((sheet) => (sheet.sheetName === name ? change(sheet) : sheet)),
      }),
      true
    );
  }

  function updateCellValue(row: DynamicMatrixRow, key: string, value: string) {
    updateRow(
      client,
      row,
      (current, columns) => {
        const rawValues = { ...current.rawValues, [key]: value };
        return { ...withMeta(current, recomputeRowMeta(rawValues, columns)), rawValues };
      },
      true
    );
  }

  function addRowToGroup(id: string | undefined, name: string) {
    if (!id) return;
    editSheet(id, name, (sheet) => {
      const rawValues = Object.fromEntries(sheet.columns.map((c) => [c.key, '']));
      const meta = recomputeRowMeta(rawValues, sheet.columns);
      const row: DynamicMatrixRow = {
        __id: `${id}_${name}_new_${Date.now()}`,
        __rowNumber: sheet.rows.length + 1,
        __systemId: id,
        __systemName: sheet.rows[0]?.__systemName,
        __sheetName: name,
        rawValues,
        meta,
        checkStatus: 'untestable',
      };
      return { ...sheet, rows: [...sheet.rows, row] };
    });
  }

  function deleteRowFromGroup(row: DynamicMatrixRow) {
    if (!row.__systemId || !row.__sheetName) return;
    editSheet(row.__systemId, row.__sheetName, (sheet) => ({
      ...sheet,
      rows: sheet.rows.filter((r) => r.__id !== row.__id).map((r, i) => ({ ...r, __rowNumber: i + 1 })),
    }));
  }

  function editColumns(id: string, name: string, change: (cols: DetectedColumn[]) => DetectedColumn[]) {
    editSheet(id, name, (sheet) => {
      const columns = change(sheet.columns);
      const rows = sheet.rows.map((row) => {
        const rawValues = Object.fromEntries(columns.map((c) => [c.key, row.rawValues[c.key] ?? '']));
        return { ...withMeta(row, recomputeRowMeta(rawValues, columns)), rawValues };
      });
      return { ...sheet, columns, rows };
    });
  }

  function addColumnToGroup(id: string | undefined, name: string, title: string) {
    if (!id) return;
    editColumns(id, name, (cols) => [
      ...cols,
      {
        key: 'col_' + Date.now(),
        headerTitle: title.trim(),
        semanticRole: detectColumnSemanticRole(title),
      },
    ]);
  }

  function deleteColumnFromGroup(id: string | undefined, name: string, key: string) {
    if (!id) return;
    editColumns(id, name, (cols) => (cols.length > 1 ? cols.filter((c) => c.key !== key) : cols));
  }

  function renameColumnInGroup(id: string | undefined, name: string, key: string, title: string) {
    if (!id) return;
    editColumns(id, name, (cols) =>
      cols.map((c) =>
        c.key === key
          ? {
              ...c,
              headerTitle: title.trim(),
              semanticRole: detectColumnSemanticRole(title),
            }
          : c
      )
    );
  }

  return {
    updateCellValue,
    addRowToGroup,
    deleteRowFromGroup,
    addColumnToGroup,
    deleteColumnFromGroup,
    renameColumnInGroup,
  };
}

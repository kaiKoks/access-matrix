import { create } from 'zustand';
import type {
  ParsedMatrixSheet,
  DynamicMatrixRow,
  DetectedColumn,
  SavedMatrixSystem,
} from '@/types/matrix';
import {
  createBlankMatrixSheet,
  recomputeRowMeta,
  detectColumnSemanticRole,
} from '@/services/excelParser';

import { withMeta } from '@/utils/rowState';

interface MatrixUiState {
  activeSystemId: string;
  activeFolderId: string | null | 'ALL';
  isSidebarOpen: boolean;
  expandedFolderIds: Record<string, boolean>;
  draftFolderId: string | null;
  draftName: string;
  draftSheets: ParsedMatrixSheet[];
  activeSheetIndex: number;
  selectedRowId: string | null;
  searchQuery: string;
  columnFilter: string;
  statusFilter: string;
  isEditMode: boolean;
  edits: Record<string, SavedMatrixSystem>;
  uiError: string | null;

  setDraftMatrix: (fileName: string, sheets: ParsedMatrixSheet[], folderId?: string | null) => void;
  createNewEmptyMatrix: (name?: string, folderId?: string | null) => void;
  updateDraftRow: (rowId: string, updater: (r: DynamicMatrixRow) => DynamicMatrixRow) => void;
  addDraftRow: (sheetName?: string, sectionTitle?: string) => void;
  deleteDraftRow: (rowId: string) => void;
  addDraftColumn: (headerTitle: string) => void;
  deleteDraftColumn: (colKey: string) => void;
  renameDraftColumn: (colKey: string, newTitle: string) => void;
  setDraftName: (name: string) => void;
  setDraftFolderId: (folderId: string | null) => void;
  clearDraft: () => void;
  selectSystem: (id: string) => void;
  setActiveFolderId: (id: string | null | 'ALL') => void;
  toggleSidebar: () => void;
  setIsSidebarOpen: (isOpen: boolean) => void;
  toggleFolderExpanded: (folderId: string) => void;
  setFolderExpanded: (folderId: string, expanded: boolean) => void;
  setActiveSheetIndex: (idx: number) => void;
  setSelectedRowId: (id: string | null) => void;
  setSearchQuery: (query: string) => void;
  setColumnFilter: (colKey: string) => void;
  setStatusFilter: (filter: string) => void;
  setIsEditMode: (edit: boolean) => void;
  setUiError: (err: string | null) => void;
}

export const useMatrixStore = create<MatrixUiState>((set, get) => ({
  activeSystemId: 'ALL',
  activeFolderId: 'ALL',
  isSidebarOpen: true,
  expandedFolderIds: {},
  draftFolderId: null,
  draftName: '',
  draftSheets: [],
  activeSheetIndex: 0,
  selectedRowId: null,
  searchQuery: '',
  columnFilter: 'ALL',
  statusFilter: 'all',
  isEditMode: false,
  edits: {},
  uiError: null,

  setActiveFolderId: (activeFolderId) =>
    set({
      activeFolderId,
      // если переключаем папку, сбрасываем точечный выбор конкретной матрицы на ALL
      activeSystemId: 'ALL',
      selectedRowId: null,
      activeSheetIndex: 0,
    }),

  toggleSidebar: () => set((state) => ({ isSidebarOpen: !state.isSidebarOpen })),
  setIsSidebarOpen: (isSidebarOpen) => set({ isSidebarOpen }),

  toggleFolderExpanded: (folderId) =>
    set((state) => ({
      expandedFolderIds: {
        ...state.expandedFolderIds,
        [folderId]: !state.expandedFolderIds[folderId],
      },
    })),

  setFolderExpanded: (folderId, expanded) =>
    set((state) => ({
      expandedFolderIds: {
        ...state.expandedFolderIds,
        [folderId]: expanded,
      },
    })),

  setDraftFolderId: (draftFolderId) => set({ draftFolderId }),

  setDraftMatrix: (fileName, sheets, folderId) => {
    if (get().draftSheets.length && !confirm('Заменить несохранённый черновик?')) return;
    const cleanName =
      fileName
        .replace(/\.xlsx?$/i, '')
        .replace(/^Матрица доступа\s*[-–]?\s*/i, '')
        .trim() || fileName;

    const enriched = sheets
      .filter((sh) => Array.isArray(sh.rows) && sh.rows.length > 0)
      .map((sh): ParsedMatrixSheet => ({
        ...sh,
        rows: sh.rows.map((r, idx): DynamicMatrixRow => ({
          ...r,
          __id: `draft_${sh.sheetName}_${r.__rowNumber || idx + 1}`,
          __systemId: 'DRAFT',
          __systemName: cleanName,
          __sheetName: sh.sheetName,
        })),
      }));

    set((state) => ({
      draftName: cleanName,
      draftSheets: enriched,
      draftFolderId:
        folderId !== undefined
          ? folderId
          : state.activeFolderId !== 'ALL'
          ? state.activeFolderId
          : null,
      activeSystemId: 'DRAFT',
      activeSheetIndex: 0,
      selectedRowId: null,
      columnFilter: 'ALL',
      uiError: null,
    }));
  },

  createNewEmptyMatrix: (name = 'Новая матрица', folderId) => {
    if (get().draftSheets.length && !confirm('Заменить несохранённый черновик?')) return;
    const blankSheet = createBlankMatrixSheet('Основной');
    blankSheet.rows = blankSheet.rows.map((r): DynamicMatrixRow => ({
      ...r,
      __systemName: name,
    }));

    set((state) => ({
      draftName: name,
      draftSheets: [blankSheet],
      draftFolderId:
        folderId !== undefined
          ? folderId
          : state.activeFolderId !== 'ALL'
          ? state.activeFolderId
          : null,
      activeSystemId: 'DRAFT',
      activeSheetIndex: 0,
      selectedRowId: null,
      columnFilter: 'ALL',
      isEditMode: true,
      uiError: null,
    }));
  },

  setDraftName: (draftName) =>
    set((state) => ({
      draftName,
      draftSheets: state.draftSheets.map((sh): ParsedMatrixSheet => ({
        ...sh,
        rows: sh.rows.map((r): DynamicMatrixRow => ({ ...r, __systemName: draftName })),
      })),
    })),

  updateDraftRow: (rowId, updater) =>
    set((state) => ({
      draftSheets: state.draftSheets.map((sh): ParsedMatrixSheet => ({
        ...sh,
        rows: sh.rows.map((r): DynamicMatrixRow => (r.__id === rowId ? updater(r) : r)),
      })),
    })),

  addDraftRow: (targetSheetName, sectionTitle) =>
    set((state) => {
      const sheetIdx = targetSheetName
        ? state.draftSheets.findIndex((s) => s.sheetName === targetSheetName)
        : state.activeSheetIndex;
      const validIdx = sheetIdx >= 0 ? sheetIdx : 0;

      const nextSheets = state.draftSheets.map((sh, idx): ParsedMatrixSheet => {
        if (idx !== validIdx) return sh;
        const nextNum = sh.rows.length + 1;
        const emptyValues: Record<string, string> = {};
        sh.columns.forEach((c) => {
          emptyValues[c.key] = '';
        });

        const meta = recomputeRowMeta(emptyValues, sh.columns);
        const newRow: DynamicMatrixRow = {
          __id: `draft_${sh.sheetName}_${nextNum}_${Date.now()}`,
          __rowNumber: nextNum,
          __sectionTitle: sectionTitle,
          __systemId: 'DRAFT',
          __systemName: state.draftName || 'Новая матрица',
          __sheetName: sh.sheetName,
          rawValues: emptyValues,
          meta,
          checkStatus: meta.isTestable ? 'idle' : 'untestable',
        };

        return {
          ...sh,
          rows: [...sh.rows, newRow],
        };
      });

      return { draftSheets: nextSheets };
    }),

  deleteDraftRow: (rowId) =>
    set((state) => ({
      selectedRowId: state.selectedRowId === rowId ? null : state.selectedRowId,
      draftSheets: state.draftSheets.map((sh): ParsedMatrixSheet => {
        const filtered = sh.rows
          .filter((r) => r.__id !== rowId)
          .map((r, i): DynamicMatrixRow => ({ ...r, __rowNumber: i + 1 }));
        return { ...sh, rows: filtered };
      }),
    })),

  addDraftColumn: (headerTitle) =>
    set((state) => {
      const cleanTitle = headerTitle.trim();
      if (!cleanTitle) return state;

      const nextSheets = state.draftSheets.map((sh, idx): ParsedMatrixSheet => {
        if (idx !== state.activeSheetIndex) return sh;
        const newColKey = `col_${Date.now()}`;
        const newCol: DetectedColumn = {
          key: newColKey,
          headerTitle: cleanTitle,
          semanticRole: detectColumnSemanticRole(cleanTitle),
        };
        const updatedCols = [...sh.columns, newCol];
        const updatedRows = sh.rows.map((r): DynamicMatrixRow => {
          const nextRaw = { ...r.rawValues, [newColKey]: '' };
          const nextMeta = recomputeRowMeta(nextRaw, updatedCols);
          return {
            ...withMeta(r, nextMeta),
            rawValues: nextRaw,
          };
        });
        return { ...sh, columns: updatedCols, rows: updatedRows };
      });

      return { draftSheets: nextSheets };
    }),

  deleteDraftColumn: (colKey) =>
    set((state) => {
      const nextSheets = state.draftSheets.map((sh, idx): ParsedMatrixSheet => {
        if (idx !== state.activeSheetIndex || sh.columns.length <= 1) return sh;
        const updatedCols = sh.columns.filter((c) => c.key !== colKey);
        const updatedRows = sh.rows.map((r): DynamicMatrixRow => {
          const nextRaw = { ...r.rawValues };
          delete nextRaw[colKey];
          const nextMeta = recomputeRowMeta(nextRaw, updatedCols);
          return {
            ...withMeta(r, nextMeta),
            rawValues: nextRaw,
          };
        });
        return { ...sh, columns: updatedCols, rows: updatedRows };
      });

      return { draftSheets: nextSheets };
    }),

  renameDraftColumn: (colKey, newTitle) =>
    set((state) => {
      const cleanTitle = newTitle.trim();
      if (!cleanTitle) return state;

      const nextSheets = state.draftSheets.map((sh, idx): ParsedMatrixSheet => {
        if (idx !== state.activeSheetIndex) return sh;
        const updatedCols = sh.columns.map((c): DetectedColumn =>
          c.key === colKey
            ? {
                ...c,
                headerTitle: cleanTitle,
                semanticRole: detectColumnSemanticRole(cleanTitle),
              }
            : c
        );
        const updatedRows = sh.rows.map((r): DynamicMatrixRow => {
          const nextMeta = recomputeRowMeta(r.rawValues, updatedCols);
          return {
            ...withMeta(r, nextMeta),
          };
        });
        return { ...sh, columns: updatedCols, rows: updatedRows };
      });

      return { draftSheets: nextSheets };
    }),

  clearDraft: () =>
    set({ draftName: '', draftSheets: [], draftFolderId: null }),

  selectSystem: (id) =>
    set({
      activeSystemId: id,
      activeSheetIndex: 0,
      selectedRowId: null,
      columnFilter: 'ALL',
      uiError: null,
    }),

  setActiveSheetIndex: (idx) => set({ activeSheetIndex: idx, selectedRowId: null }),
  setSelectedRowId: (selectedRowId) => set({ selectedRowId }),
  setSearchQuery: (searchQuery) => set({ searchQuery }),
  setColumnFilter: (columnFilter) => set({ columnFilter }),
  setStatusFilter: (statusFilter) => set({ statusFilter }),
  setIsEditMode: (isEditMode) =>
    set((state) => ({
      isEditMode,
      selectedRowId: isEditMode ? null : state.selectedRowId,
    })),
  setUiError: (uiError) => set({ uiError }),
}));
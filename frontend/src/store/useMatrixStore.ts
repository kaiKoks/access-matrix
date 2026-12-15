import { create } from 'zustand';
import type { ParsedMatrixSheet, DynamicMatrixRow, SavedMatrixSystem } from '@/types/matrix';
import { createBlankMatrixSheet } from '@/services/excelParser';

interface MatrixUiState {
  activeSystemId: string;
  activeFolderId: string | null | 'ALL';
  isSidebarOpen: boolean;
  expandedFolderIds: Record<string, boolean>;
  draftFolderId: string | null;
  draftGeneration: number;
  draftName: string;
  draftSheets: ParsedMatrixSheet[];
  activeSheetIndex: number;
  selectedRowId: string | null;
  searchQuery: string;
  columnFilter: string;
  statusFilter: string;
  isEditMode: boolean;
  edits: Record<string, SavedMatrixSystem>;
  localStatus: string;
  uiError: string | null;

  setDraftMatrix: (fileName: string, sheets: ParsedMatrixSheet[], folderId?: string | null) => void;
  createNewEmptyMatrix: (name?: string, folderId?: string | null) => void;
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
  draftGeneration: 0,
  draftName: '',
  draftSheets: [],
  activeSheetIndex: 0,
  selectedRowId: null,
  searchQuery: '',
  columnFilter: 'ALL',
  statusFilter: 'all',
  isEditMode: false,
  edits: {},
  localStatus: '',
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
        folderId !== undefined ? folderId : state.activeFolderId !== 'ALL' ? state.activeFolderId : null,
      draftGeneration: state.draftGeneration + 1,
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
        folderId !== undefined ? folderId : state.activeFolderId !== 'ALL' ? state.activeFolderId : null,
      draftGeneration: state.draftGeneration + 1,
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

  clearDraft: () => set({ draftName: '', draftSheets: [], draftFolderId: null }),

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

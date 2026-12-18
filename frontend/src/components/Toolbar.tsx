import { canCheck, canEdit, roleNames, signOut, user } from '@/services/auth';
import { MatrixSearch } from './MatrixSearch';
import React, { useRef, useEffect } from 'react';
import { useMatrixStore } from '@/store/useMatrixStore';
import {
  useCatalogQuery,
  useFoldersQuery,
  useSaveSystemMutation,
  useDeleteSystemMutation,
  useCheckBatchMutation,
} from '@/hooks/useMatrixQueries';
import { parseExcelMatrix } from '@/services/excelParser';
import { exportFilteredGroupsToExcel } from '@/services/excelExport';
import { getFolderPath, getFolderBreadcrumbString } from '@/utils/folderTree';
import { AesLogo } from '@/components/AesLogo';
import {
  Upload,
  Play,
  Layers,
  Download,
  Save,
  Database,
  Trash2,
  AlertTriangle,
  X,
  FilePlus2,
  Pencil,
  PanelLeft,
  ChevronRight,
  Folder,
} from 'lucide-react';
import { parseSearchInput } from '@/utils/matrixFilter';

export const Toolbar: React.FC = () => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const {
    data: catalog = [],
    groups: visibleGroups,
    staleEdits,
    incomplete,
    more,
    waiting,
    total,
    shown,
    loadMore,
    refetch,
    isError: catalogError,
    isLoading: catalogLoading,
  } = useCatalogQuery();
  const { data: folders = [] } = useFoldersQuery();
  const saveMutation = useSaveSystemMutation();
  const deleteMutation = useDeleteSystemMutation();
  const batchCheckMutation = useCheckBatchMutation();

  const activeSystemId = useMatrixStore((s) => s.activeSystemId);
  const activeFolderId = useMatrixStore((s) => s.activeFolderId);
  const isSidebarOpen = useMatrixStore((s) => s.isSidebarOpen);
  const draftFolderId = useMatrixStore((s) => s.draftFolderId);
  const draftName = useMatrixStore((s) => s.draftName);
  const draftSheets = useMatrixStore((s) => s.draftSheets);
  const activeSheetIndex = useMatrixStore((s) => s.activeSheetIndex);
  const searchQuery = useMatrixStore((s) => s.searchQuery);
  const statusFilter = useMatrixStore((s) => s.statusFilter);
  const isEditMode = useMatrixStore((s) => s.isEditMode);
  const edits = useMatrixStore((s) => s.edits);
  const localStatus = useMatrixStore((s) => s.localStatus);
  const uiError = useMatrixStore((s) => s.uiError);
  const {
    toggleSidebar,
    setDraftFolderId,
    setActiveFolderId,
    clearDraft,
    setDraftMatrix,
    createNewEmptyMatrix,
    setDraftName,
    selectSystem,
    setActiveSheetIndex,
    setSearchQuery,
    setStatusFilter,
    setIsEditMode,
    setUiError,
  } = useMatrixStore.getState();

  const hasUnsavedChanges = !!edits[activeSystemId];
  const pending = Object.values(edits);
  const dirty = pending.length > 0 || draftSheets.length > 0;
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = true;
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  const { matrixTags } = parseSearchInput(searchQuery);
  const isMultiMatrixMode = activeSystemId === 'ALL' || matrixTags.length > 0;

  const currentSystem = catalog.find((c) => c.id === activeSystemId);
  const singleSystemSheets =
    activeSystemId === 'DRAFT' ? draftSheets : currentSystem ? currentSystem.sheets : [];

  let visibleCount = 0;
  let testableCount = 0;
  for (const group of visibleGroups) {
    visibleCount += group.rows.length;
    for (const row of group.rows) {
      if (row.meta.isTestable) testableCount++;
    }
  }

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      setUiError(null);
      const parsed = await parseExcelMatrix(file);
      if (parsed.length === 0) {
        setUiError('В выбранном Excel-файле не найдено таблиц с правилами доступа');
        return;
      }
      setDraftMatrix(file.name, parsed);
    } catch (err: any) {
      setUiError(err?.message || 'Ошибка при чтении Excel-файла');
    }
    e.target.value = '';
  };

  const handleSaveToBackend = async () => {
    const targetName =
      activeSystemId === 'DRAFT'
        ? (draftName || 'Новая матрица').trim()
        : currentSystem?.name || 'Матрица';
    const targetSheets = activeSystemId === 'DRAFT' ? draftSheets : currentSystem?.sheets || [];
    const targetFolderId = activeSystemId === 'DRAFT' ? draftFolderId : currentSystem?.folderId;

    if (!targetSheets.length) return;
    try {
      await saveMutation.mutateAsync({
        draftGeneration: useMatrixStore.getState().draftGeneration,
        id: currentSystem?.id,
        version: currentSystem?.version,
        name: targetName,
        sheets: targetSheets,
        folderId: targetFolderId,
      });
    } catch {
      // Ошибка отображается через uiError
    }
  };

  const handleExport = async () => {
    if (visibleGroups.length === 0) return;
    const prefix = visibleGroups.length === 1 ? visibleGroups[0].systemName : 'Сводный_отчет_матриц';
    try {
      await exportFilteredGroupsToExcel(visibleGroups, prefix);
    } catch (error) {
      setUiError(error instanceof Error ? error.message : 'Не удалось экспортировать Excel');
    }
  };

  return (
    <div className="bg-cool-gray-10/40 border-b border-rao-grey/20 shrink-0">
      <div className="px-6 py-2.5 space-y-2.5">
        {localStatus && (
          <span role="status" className="text-xs text-cool-gray-4">
            {localStatus}
          </span>
        )}
        {pending.length > 0 && (
          <div className="flex flex-wrap gap-3 text-xs text-brand-yellow">
            <span>Несохранённые матрицы</span>
            {pending.map((item) => (
              <button
                key={item.id}
                className="underline"
                onClick={() => {
                  selectSystem(item.id);
                  setSearchQuery('');
                }}
              >
                {item.name}
                {staleEdits.has(item.id) ? ' · на сервере новая версия' : ''}
              </button>
            ))}
          </div>
        )}
        {/* Фирменная шапка: Официальный логотип АО «Алтайэнергосбыт» и статус */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pb-2 border-b border-rao-grey/20">
          <div className="flex items-center gap-3.5">
            <AesLogo />
            <div className="hidden sm:block h-7 w-px bg-rao-grey/30" />
            <div className="hidden sm:flex flex-col">
              <span className="text-[12px] font-bold tracking-wide text-white uppercase">
                Служба управления матрицами сетевого доступа
              </span>
              <span className="text-[10px] text-rao-grey">
                Контур информационной безопасности и сетевой инфраструктуры
              </span>
            </div>
          </div>

          <div className="flex items-center gap-3 text-xs">
            {user && (
              <div className="flex items-center gap-3">
                <div className="text-right">
                  <div className="font-semibold text-white">{user.name}</div>
                  <div className="text-rao-grey">{roleNames[user.role]}</div>
                </div>
                <button className="rounded-md border border-rao-grey/30 px-3 py-1.5 hover:text-brand-sky" onClick={() => void signOut()}>Выйти</button>
              </div>
            )}
            <div className="flex items-center gap-2 px-2.5 py-1 rounded-md bg-cool-gray-10/60 border border-rao-grey/20 text-rao-grey">
              <span className={catalogError ? 'text-brand-red' : 'text-cool-gray-1'}>
                {catalogError ? 'Каталог недоступен' : catalogLoading ? 'Загрузка…' : 'Каталог загружен'}
              </span>
            </div>
            <div className="hidden md:flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-cool-gray-10/60 border border-rao-grey/20 text-[11px] text-rao-grey">
              <span>Матриц в каталоге:</span>
              <span className="text-white font-mono font-bold">{catalog.length}</span>
            </div>
          </div>
        </div>

        {/* Панель оперативного управления */}
        <div className="flex flex-col xl:flex-row gap-3 items-center justify-between">
          {/* Левая часть: каталог, загрузка, создание с нуля, сохранение */}
          <div className="flex items-center gap-2 xl:w-auto flex-wrap">
            <button
              type="button"
              onClick={toggleSidebar}
              className={`p-1.5 rounded-lg border transition ${
                isSidebarOpen
                  ? 'bg-cool-gray-10/80 text-white border-rao-grey/40 hover:bg-cool-gray-10'
                  : 'bg-cool-gray-10/50 text-rao-grey hover:text-white border-rao-grey/20 hover:border-brand-cyan'
              }`}
              title={isSidebarOpen ? 'Скрыть боковую панель каталога' : 'Показать дерево папок'}
            >
              <PanelLeft className="w-4 h-4" />
            </button>

            {canEdit() && (
              <>
                {activeSystemId !== 'ALL' && activeSystemId !== 'DRAFT' && currentSystem && (
                  <button
                    onClick={() => {
                      if (confirm('Удалить матрицу «' + currentSystem.name + '»?'))
                        deleteMutation.mutate(currentSystem);
                    }}
                    title="Удалить матрицу с бэкенда"
                    className="p-2 rounded-lg bg-cool-gray-10/50 hover:bg-brand-red/20 text-rao-grey hover:text-brand-red border border-rao-grey/20 transition"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}

                <input
                  type="file"
                  ref={fileInputRef}
                  onChange={handleFileUpload}
                  accept=".xlsx, .xls"
                  className="hidden"
                />
                <button
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-cool-gray-10/50 hover:bg-cool-gray-10 text-cool-gray-1 text-xs font-medium border border-rao-grey/20 hover:border-brand-cyan transition"
                >
                  <Upload className="w-3.5 h-3.5 text-brand-cyan" />
                  Открыть (.xlsx)
                </button>

                <button
                  onClick={() => createNewEmptyMatrix('Новая матрица')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-cool-gray-10/50 hover:bg-cool-gray-10 text-brand-lightgreen text-xs font-medium border border-rao-grey/20 hover:border-brand-green transition"
                  title="Создать и заполнить новую матрицу прямо в программе"
                >
                  <FilePlus2 className="w-3.5 h-3.5 text-brand-lightgreen" />
                  Создать матрицу
                </button>

                <button
                  onClick={() => setIsEditMode(!isEditMode)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border transition ${
                    isEditMode
                      ? 'bg-rao-orange/20 text-rao-orange border-rao-orange/60'
                      : 'bg-cool-gray-10/50 hover:bg-cool-gray-10 text-cool-gray-1 border border-rao-grey/20'
                  }`}
                >
                  <Pencil className="w-3.5 h-3.5" />
                  {isEditMode ? 'Режим правки: ВКЛ' : 'Редактировать'}
                </button>

                {(activeSystemId === 'DRAFT' || hasUnsavedChanges) &&
                  (draftSheets.length > 0 || currentSystem) && (
                    <div className="flex items-center gap-1.5 bg-black/60 p-1 rounded-lg border border-rao-orange/40">
                      {activeSystemId === 'DRAFT' && (
                        <>
                          <input
                            type="text"
                            value={draftName}
                            onChange={(e) => setDraftName(e.target.value)}
                            placeholder="Имя матрицы..."
                            className="px-2.5 py-1 bg-transparent text-xs text-white focus:outline-none w-32"
                          />
                          <select
                            value={draftFolderId || ''}
                            onChange={(e) => setDraftFolderId(e.target.value || null)}
                            className="px-2 py-1 bg-cool-gray-10/80 border border-rao-grey/20 text-[11px] text-cool-gray-1 rounded focus:outline-none max-w-32 truncate"
                            title="Папка для сохранения матрицы"
                          >
                            <option value="" className="bg-cool-gray-10 text-white">
                              📁 /
                            </option>
                            {folders.map((f) => (
                              <option key={f.id} value={f.id} className="bg-cool-gray-10 text-white">
                                📁 {getFolderBreadcrumbString(folders, f.id)}
                              </option>
                            ))}
                          </select>
                        </>
                      )}
                      <button
                        disabled={saveMutation.isPending}
                        onClick={handleSaveToBackend}
                        className="inline-flex items-center gap-1.5 px-3 py-1 rounded-md bg-rao-orange hover:bg-rao-orange/90 text-white text-xs font-semibold transition disabled:opacity-50 shadow-sm"
                      >
                        <Save className="w-3.5 h-3.5" />
                        {saveMutation.isPending ? 'Сохранение…' : 'Сохранить в БД'}
                      </button>
                      {activeSystemId === 'DRAFT' && (
                        <button
                          className="px-2 text-xs text-rao-grey"
                          disabled={saveMutation.isPending}
                          onClick={() => {
                            if (confirm('Удалить локальный черновик?')) {
                              clearDraft();
                              selectSystem('ALL');
                            }
                          }}
                        >
                          Отменить
                        </button>
                      )}
                      {hasUnsavedChanges && (
                        <button
                          className="px-2 text-xs text-rao-grey"
                          disabled={saveMutation.isPending}
                          onClick={() => {
                            if (!confirm('Отменить несохранённые изменения этой матрицы?')) return;
                            const remaining = { ...edits };
                            delete remaining[activeSystemId];
                            useMatrixStore.setState({ edits: remaining, uiError: null });
                          }}
                        >
                          Отменить правки
                        </button>
                      )}
                    </div>
                  )}
              </>
            )}
            {!isMultiMatrixMode && singleSystemSheets.length > 1 && (
              <div className="flex items-center gap-1.5 bg-black/60 p-1 rounded-lg border border-rao-grey/20">
                <Layers className="w-4 h-4 text-rao-grey ml-1.5" />
                {singleSystemSheets.map((s, idx) => (
                  <button
                    key={s.sheetName}
                    onClick={() => setActiveSheetIndex(idx)}
                    className={`px-2.5 py-1 rounded-md text-xs font-medium transition ${
                      activeSheetIndex === idx
                        ? 'bg-rao-blue text-white border border-brand-cyan/50'
                        : 'text-rao-grey hover:text-white'
                    }`}
                  >
                    {s.sheetName}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Правая часть: умный поиск по столбцам, статус и экспорт */}
          <div className="flex items-center gap-2 w-full xl:w-auto justify-end flex-wrap">
            <MatrixSearch />
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="px-2.5 py-1.5 bg-black/60 border border-rao-grey/20 rounded-lg text-xs text-cool-gray-1 focus:outline-none focus:border-brand-cyan cursor-pointer"
            >
              <option value="all" className="bg-cool-gray-10 text-white">
                Все статусы
              </option>
              <option value="accessible" className="bg-cool-gray-10 text-brand-lightgreen">
                Доступен
              </option>
              <option value="partial" className="bg-cool-gray-10 text-brand-yellow">
                Частично доступно
              </option>
              <option value="incomplete" className="bg-cool-gray-10 text-brand-yellow">
                Неполная проверка
              </option>
              <option value="blocked" className="bg-cool-gray-10 text-brand-red">
                Закрыт
              </option>
              <option value="error" className="bg-cool-gray-10 text-brand-yellow">
                Ошибка API
              </option>
              <option value="untestable" className="bg-cool-gray-10 text-rao-grey">
                Недоступно
              </option>
              <option value="idle" className="bg-cool-gray-10 text-cool-gray-4">
                Не проверен
              </option>
            </select>

            {catalogError && (
              <button className="text-xs text-brand-yellow" onClick={() => void refetch()}>
                Повторить загрузку
              </button>
            )}
            {more && (
              <div className="flex items-center gap-2 text-xs text-cool-gray-1">
                <span>
                  {shown} из {total} матриц
                </span>
                <button disabled={waiting} className="text-brand-cyan" onClick={() => loadMore()}>
                  Ещё
                </button>
                <button disabled={waiting} className="text-brand-cyan" onClick={() => loadMore(true)}>
                  Загрузить все
                </button>
              </div>
            )}
            {visibleCount > 0 && (
              <>
                <button
                  disabled={
                    incomplete &&
                    !(hasUnsavedChanges && !isMultiMatrixMode) &&
                    activeSystemId !== 'DRAFT'
                  }
                  onClick={handleExport}
                  title="Экспортировать текущую (отфильтрованную) таблицу в Excel"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-cool-gray-10/50 hover:bg-cool-gray-10 text-cool-gray-1 text-xs font-medium border border-rao-grey/20 hover:border-brand-cyan transition"
                >
                  <Download className="w-3.5 h-3.5 text-brand-cyan" />
                  Экспорт ({visibleCount})
                </button>

                <button
                  disabled={
                    (incomplete && activeSystemId !== 'DRAFT') ||
                    !canCheck() || batchCheckMutation.isPending ||
                    testableCount === 0
                  }
                  onClick={() => batchCheckMutation.mutate(visibleGroups.flatMap((group) => group.rows))}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-rao-orange hover:bg-rao-orange/90 text-white text-xs font-bold transition disabled:opacity-40 disabled:cursor-not-allowed shadow-md hover:shadow-rao-orange/20"
                >
                  <Play className="w-3.5 h-3.5 fill-current" />
                  {batchCheckMutation.isPending ? 'Проверка...' : `Проверить (${testableCount})`}
                </button>
              </>
            )}
          </div>
        </div>

        {/* Хлебные крошки (Breadcrumbs) текущей навигации */}
        <div className="flex items-center gap-1.5 text-xs text-rao-grey pt-1.5 border-t border-rao-grey/20 overflow-x-auto">
          <span className="text-rao-grey font-medium shrink-0">Путь:</span>
          <button
            type="button"
            onClick={() => {
              setActiveFolderId('ALL');
              selectSystem('ALL');
            }}
            className={`hover:text-white transition shrink-0 ${
              activeFolderId === 'ALL' && activeSystemId === 'ALL'
                ? 'text-white font-semibold'
                : 'text-cool-gray-4'
            }`}
          >
            Все матрицы
          </button>

          {activeFolderId !== 'ALL' && (
            <>
              <ChevronRight className="w-3 h-3 text-cool-gray-8 shrink-0" />
              {activeFolderId === null ? (
                <span className="text-white font-medium shrink-0">/</span>
              ) : (
                getFolderPath(folders, activeFolderId).map((f, idx, arr) => (
                  <React.Fragment key={f.id}>
                    <button
                      type="button"
                      onClick={() => {
                        setActiveFolderId(f.id);
                        if (activeSystemId !== 'ALL' && currentSystem?.folderId !== f.id) {
                          selectSystem('ALL');
                        }
                      }}
                      className={`hover:text-white transition flex items-center gap-1 shrink-0 ${
                        idx === arr.length - 1 && activeSystemId === 'ALL'
                          ? 'text-white font-semibold'
                          : 'text-cool-gray-4'
                      }`}
                    >
                      <Folder className="w-3 h-3 text-rao-orange" />
                      <span>{f.name}</span>
                    </button>
                    {idx < arr.length - 1 && (
                      <ChevronRight className="w-3 h-3 text-cool-gray-8 shrink-0" />
                    )}
                  </React.Fragment>
                ))
              )}
            </>
          )}

          {activeSystemId !== 'ALL' && (
            <>
              <ChevronRight className="w-3 h-3 text-cool-gray-8 shrink-0" />
              <span className="text-white font-semibold flex items-center gap-1 truncate">
                <Database className="w-3 h-3 text-brand-cyan shrink-0" />
                <span className="truncate">
                  {activeSystemId === 'DRAFT' ? `Черновик: ${draftName}` : currentSystem?.name}
                </span>
              </span>
            </>
          )}
        </div>

        {uiError && (
          <div className="flex items-center justify-between gap-2 px-3.5 py-2 rounded-lg bg-brand-red/15 border border-brand-red/40 text-brand-red text-xs">
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-brand-red shrink-0" />
              <span>{uiError}</span>
            </div>
            <button
              onClick={() => setUiError(null)}
              className="p-0.5 hover:bg-brand-red/20 rounded text-brand-red"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>
    </div>
  );
};

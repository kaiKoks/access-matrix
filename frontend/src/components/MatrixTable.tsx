import { canEdit } from '@/services/auth';
import React, { useState, useRef } from 'react';
import { useMatrixStore } from '@/store/useMatrixStore';
import {
  useCatalogQuery,
  useFoldersQuery,
  useMatrixEditorActions,
  useMoveSystemMutation,
} from '@/hooks/useMatrixQueries';
import type { MatrixViewGroup, SavedMatrixSystem } from '@/types/matrix';
import { getFolderBreadcrumbString } from '@/utils/folderTree';
import { MoveMatrixModal } from '@/components/MoveMatrixModal';
import { Database, Folder, FolderInput, AlertTriangle, RefreshCw, Plus } from 'lucide-react';

import { MatrixHeader, type SortConfig } from './MatrixHeader';
import { MatrixRows } from './MatrixRows';
import { GrabScrollTable } from './GrabScrollTable';

const collator = new Intl.Collator('ru', { numeric: true });

export const MatrixTable: React.FC = () => {
  const {
    data: catalog = [],
    groups: visibleGroups,
    isLoading,
    isError,
    error,
    refetch,
  } = useCatalogQuery();
  const { data: folders = [] } = useFoldersQuery();
  const moveSystemMutation = useMoveSystemMutation();
  const { addRowToGroup } = useMatrixEditorActions();
  const activeSystemId = useMatrixStore((s) => s.activeSystemId);
  const isEditMode = useMatrixStore((s) => s.isEditMode);
  const { setIsEditMode, createNewEmptyMatrix } = useMatrixStore.getState();

  const [sortConfig, setSortConfig] = useState<SortConfig | null>(null);

  // Состояние перемещения матрицы в папку
  const [moveModalOpen, setMoveModalOpen] = useState(false);
  const [matrixToMove, setMatrixToMove] = useState<SavedMatrixSystem | null>(null);

  const wasDraggedRef = useRef(false);

  const handleSort = (groupId: string, key: string) => {
    setSortConfig((prev) => {
      if (prev?.groupId === groupId && prev.key === key) {
        return prev.direction === 'asc' ? { groupId, key, direction: 'desc' } : null;
      }
      return { groupId, key, direction: 'asc' };
    });
  };

  if (isError && !visibleGroups.length && activeSystemId !== 'DRAFT') {
    return (
      <div className="flex-1 flex flex-col items-center justify-center p-12 text-center">
        <div className="max-w-md bg-cool-gray-10/40 border border-brand-red/40 rounded-xl p-6 space-y-3 shadow-xl">
          <AlertTriangle className="w-8 h-8 text-brand-red mx-auto" />
          <h3 className="text-sm font-bold text-white">Ошибка подключения к серверу бэкенда</h3>
          <p className="text-xs text-rao-grey leading-relaxed">
            {(error as Error)?.message || 'Сервер http://localhost:3000 не отвечает.'}
          </p>
          <div className="flex items-center justify-center gap-2 pt-1">
            <button
              onClick={() => refetch()}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-cool-gray-10/50 hover:bg-cool-gray-10 text-cool-gray-1 text-xs font-medium border border-rao-grey/20 transition"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Повторить
            </button>
            {canEdit() && (<button
              onClick={() => createNewEmptyMatrix('Локальная матрица')}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-rao-orange hover:bg-rao-orange/90 text-white text-xs font-bold transition shadow-sm"
            >
              Создать матрицу локально
            </button>)}
          </div>
        </div>
      </div>
    );
  }

  if (isLoading && activeSystemId !== 'DRAFT') {
    return (
      <div className="flex-1 flex items-center justify-center text-rao-grey text-xs">
        Загрузка каталога матриц с сервера...
      </div>
    );
  }

  if (visibleGroups.length === 0) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center text-rao-grey p-12 space-y-3">
        <p className="text-sm text-cool-gray-1">
          Нет отображаемых правил (каталог пуст или не найдено совпадений по фильтру)
        </p>
        {canEdit() && (<button
          onClick={() => createNewEmptyMatrix('Новая матрица')}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-rao-orange hover:bg-rao-orange/90 text-white text-xs font-bold transition shadow-md"
        >
          <Plus className="w-4 h-4" />
          Создать и заполнить матрицу с нуля
        </button>)}
      </div>
    );
  }

  return (
    <div className="flex-1 overflow-y-auto p-5 space-y-6">
      {visibleGroups.map((group: MatrixViewGroup) => {
        const sortedRows =
          sortConfig && sortConfig.groupId === group.groupId
            ? [...group.rows].sort((a, b) => {
                const aVal = String(a.rawValues[sortConfig.key] ?? '');
                const bVal = String(b.rawValues[sortConfig.key] ?? '');
                const cmp = collator.compare(aVal, bVal);
                return sortConfig.direction === 'asc' ? cmp : -cmp;
              })
            : group.rows;

        const groupSystemId = group.systemId ?? activeSystemId;

        const totalTableCols = group.columns.length + 3 + (isEditMode ? 1 : 0);

        return (
          <div
            key={group.groupId}
            className="bg-cool-gray-10/30 border border-rao-grey/20 rounded-xl shadow-md overflow-hidden flex flex-col"
          >
            {/* Шапка карточки матрицы */}
            <div className="px-4 py-2.5 bg-cool-gray-10/50 border-b border-rao-grey/20 flex flex-wrap items-center justify-between gap-2 shrink-0">
              <div className="flex items-center gap-2 flex-wrap">
                <Database className="w-3.5 h-3.5 text-brand-cyan shrink-0" />
                <span className="text-xs font-bold text-white">{group.systemName}</span>
                <span className="text-xs text-cool-gray-4">/ {group.sheetName}</span>
                {group.folderId ? (
                  <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-[11px] bg-cool-gray-10/70 text-cool-gray-1 border border-rao-grey/20">
                    <Folder className="w-3 h-3 text-rao-orange" />
                    <span>{getFolderBreadcrumbString(folders, group.folderId)}</span>
                  </span>
                ) : null}
              </div>

              {canEdit() && groupSystemId !== 'DRAFT' && (
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => {
                      const sys = catalog.find((s) => s.id === groupSystemId);
                      if (sys) {
                        setMatrixToMove(sys);
                        setMoveModalOpen(true);
                      }
                    }}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] text-cool-gray-1 hover:text-white bg-black/40 hover:bg-cool-gray-10/60 border border-rao-grey/20 hover:border-brand-cyan transition"
                    title="Переместить в другую папку..."
                  >
                    <FolderInput className="w-3 h-3 text-brand-lightgreen" />
                    <span>В папку...</span>
                  </button>
                </div>
              )}
            </div>

            <GrabScrollTable
              onDragStateChange={(moved) => {
                wasDraggedRef.current = moved;
              }}
            >
              <table className="w-full text-left text-xs border-collapse">
                <MatrixHeader
                  group={group}
                  groupSystemId={groupSystemId}
                  isEditMode={isEditMode}
                  sortConfig={sortConfig}
                  handleSort={handleSort}
                />
                <MatrixRows
                  group={group}
                  sortedRows={sortedRows}
                  totalTableCols={totalTableCols}
                  wasDraggedRef={wasDraggedRef}
                />
                {canEdit() && (<tbody>
                  <tr className="bg-cool-gray-10/20 hover:bg-cool-gray-10/40 transition">
                    <td colSpan={totalTableCols} className="p-0">
                      <button
                        type="button"
                        onClick={() => {
                          addRowToGroup(groupSystemId, group.sheetName);
                          if (!isEditMode) setIsEditMode(true);
                        }}
                        className="w-full py-2.5 px-4 flex items-center gap-2 text-xs text-rao-grey hover:text-brand-lightgreen font-medium transition"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Добавить правило доступа</span>
                      </button>
                    </td>
                  </tr>
                </tbody>)}
              </table>
            </GrabScrollTable>
          </div>
        );
      })}

      {matrixToMove && (
        <MoveMatrixModal
          isOpen={moveModalOpen}
          onClose={() => {
            setMoveModalOpen(false);
            setMatrixToMove(null);
          }}
          matrix={matrixToMove}
          folders={folders}
          onMove={async (systemId, folderId, version) => {
            await moveSystemMutation.mutateAsync({ systemId, folderId, version });
          }}
        />
      )}
    </div>
  );
};

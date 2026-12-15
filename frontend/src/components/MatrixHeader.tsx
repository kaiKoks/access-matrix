import { useState } from 'react';
import { ArrowDown, ArrowUp, ArrowUpDown, Check, Plus, X } from 'lucide-react';
import type { MatrixViewGroup } from '@/types/matrix';
import { useMatrixEditorActions } from '@/hooks/useMatrixEditor';
import { isColumnCentered } from './columnLayout';

export interface SortConfig {
  groupId: string;
  key: string;
  direction: 'asc' | 'desc';
}

export function MatrixHeader({
  group,
  groupSystemId,
  isEditMode,
  sortConfig,
  handleSort,
}: {
  group: MatrixViewGroup;
  groupSystemId: string;
  isEditMode: boolean;
  sortConfig: SortConfig | null;
  handleSort: (groupId: string, key: string) => void;
}) {
  const { addColumnToGroup, deleteColumnFromGroup, renameColumnInGroup } = useMatrixEditorActions();
  const [addingColGroupId, setAddingColGroupId] = useState<string | null>(null);
  const [newColTitle, setNewColTitle] = useState('');

  // Состояние для переименования существующего столбца
  const [renamingCol, setRenamingCol] = useState<{
    groupId: string;
    colKey: string;
    title: string;
  } | null>(null);

  const submitNewColumn = (systemId: string | undefined, sheetName: string) => {
    if (newColTitle.trim()) {
      addColumnToGroup(systemId, sheetName, newColTitle);
    }
    setNewColTitle('');
    setAddingColGroupId(null);
  };

  const submitRenameColumn = (systemId: string | undefined, sheetName: string, colKey: string) => {
    if (renamingCol && renamingCol.title.trim()) {
      renameColumnInGroup(systemId, sheetName, colKey, renamingCol.title);
    }
    setRenamingCol(null);
  };

  return (
    <thead className="bg-cool-gray-10/70 backdrop-blur-xs sticky top-0 z-20 border-b border-rao-grey/20 text-cool-gray-4 font-semibold shadow-xs">
      <tr>
        <th className="py-2.5 px-4 w-12 text-center text-cool-gray-4">№</th>
        <th className="py-2.5 px-4 w-44 whitespace-nowrap text-center text-cool-gray-1">
          Статус доступа
        </th>
        {group.columns.map((col) => {
          const isSorted = sortConfig?.groupId === group.groupId && sortConfig.key === col.key;
          const centered = isColumnCentered(col);
          const isRenamingThis =
            renamingCol?.groupId === group.groupId && renamingCol?.colKey === col.key;

          return (
            <th
              key={col.key}
              className={`py-2.5 px-4 whitespace-nowrap group ${centered ? 'text-center' : 'text-left'}`}
            >
              {isEditMode ? (
                <div className="inline-flex items-center gap-1.5 bg-black/60 border border-rao-grey/20 rounded-md px-2 py-1">
                  {isRenamingThis ? (
                    <input
                      type="text"
                      autoFocus
                      value={renamingCol.title}
                      onChange={(e) =>
                        setRenamingCol({
                          ...renamingCol,
                          title: e.target.value,
                        })
                      }
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          submitRenameColumn(groupSystemId, group.sheetName, col.key);
                        } else if (e.key === 'Escape') {
                          setRenamingCol(null);
                        }
                      }}
                      onBlur={() => submitRenameColumn(groupSystemId, group.sheetName, col.key)}
                      className="bg-transparent text-xs text-white focus:outline-none w-32"
                    />
                  ) : (
                    <button
                      type="button"
                      onClick={() =>
                        setRenamingCol({
                          groupId: group.groupId,
                          colKey: col.key,
                          title: col.headerTitle,
                        })
                      }
                      title="Нажмите, чтобы переименовать столбец"
                      className="text-cool-gray-1 hover:text-brand-cyan transition font-medium"
                    >
                      {col.headerTitle}
                    </button>
                  )}

                  {group.columns.length > 1 && (
                    <button
                      type="button"
                      onClick={() => deleteColumnFromGroup(groupSystemId, group.sheetName, col.key)}
                      title={`Удалить столбец «${col.headerTitle}»`}
                      className="p-0.5 rounded hover:bg-brand-red/20 text-cool-gray-4 hover:text-brand-red transition"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              ) : (
                <button
                  onClick={() => handleSort(group.groupId, col.key)}
                  className={`inline-flex items-center gap-1.5 hover:text-white transition font-semibold ${
                    centered ? 'justify-center mx-auto' : 'text-left'
                  }`}
                >
                  <span>{col.headerTitle}</span>
                  {isSorted ? (
                    sortConfig.direction === 'asc' ? (
                      <ArrowUp className="w-3.5 h-3.5 text-brand-cyan shrink-0" />
                    ) : (
                      <ArrowDown className="w-3.5 h-3.5 text-brand-cyan shrink-0" />
                    )
                  ) : (
                    <ArrowUpDown className="w-3 h-3 opacity-40 shrink-0" />
                  )}
                </button>
              )}
            </th>
          );
        })}

        {/* Интерактивная ячейка "+ Столбец", превращающаяся в поле ввода при клике */}
        {isEditMode && (
          <th className="py-2 px-3 whitespace-nowrap w-44 align-middle">
            {addingColGroupId === group.groupId ? (
              <div className="inline-flex items-center gap-1 bg-black/60 border border-brand-cyan rounded-md px-2 py-1">
                <input
                  type="text"
                  autoFocus
                  value={newColTitle}
                  onChange={(e) => setNewColTitle(e.target.value)}
                  placeholder="Название столбца..."
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      submitNewColumn(groupSystemId, group.sheetName);
                    } else if (e.key === 'Escape') {
                      setAddingColGroupId(null);
                      setNewColTitle('');
                    }
                  }}
                  className="bg-transparent text-xs text-white focus:outline-none w-32 font-normal"
                />
                <button
                  type="button"
                  onClick={() => submitNewColumn(groupSystemId, group.sheetName)}
                  className="p-0.5 text-brand-lightgreen hover:bg-brand-green/20 rounded"
                  title="Добавить (Enter)"
                >
                  <Check className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAddingColGroupId(null);
                    setNewColTitle('');
                  }}
                  className="p-0.5 text-cool-gray-4 hover:text-white rounded"
                  title="Отмена (Esc)"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setAddingColGroupId(group.groupId);
                  setNewColTitle('');
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-dashed border-rao-grey/30 hover:border-brand-cyan text-rao-grey hover:text-brand-cyan hover:bg-brand-cyan/10 text-xs font-normal transition"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Столбец</span>
              </button>
            )}
          </th>
        )}

        <th className="py-3 px-4 w-24 text-center">Действия</th>
      </tr>
    </thead>
  );
}

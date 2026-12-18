import { canCheck, canEdit } from '@/services/auth';
import React from 'react';
import { Play, Trash2 } from 'lucide-react';
import { isColumnCentered } from './columnLayout';
import { VirtualRows } from './VirtualRows';
import { useMatrixStore } from '@/store/useMatrixStore';
import { useCheckRowMutation, useMatrixEditorActions } from '@/hooks/useMatrixQueries';
import type { DynamicMatrixRow, MatrixViewGroup } from '@/types/matrix';
import { StatusBadge } from '@/components/StatusBadge';
import { PortCell } from '@/components/PortCell';
import { EndpointCell } from '@/components/EndpointCell';

export function MatrixRows({
  group,
  sortedRows,
  totalTableCols,
  wasDraggedRef,
}: {
  group: MatrixViewGroup;
  sortedRows: DynamicMatrixRow[];
  totalTableCols: number;
  wasDraggedRef: React.RefObject<boolean>;
}) {
  const isEditMode = useMatrixStore((s) => s.isEditMode);
  const selectedRowId = useMatrixStore((s) => s.selectedRowId);
  const { setSelectedRowId, setIsEditMode } = useMatrixStore.getState();
  const checkRowMutation = useCheckRowMutation();
  const { updateCellValue, deleteRowFromGroup } = useMatrixEditorActions();
  return (
    <VirtualRows count={sortedRows.length} columns={totalTableCols}>
      {(index) => {
        const row = sortedRows[index];
        const isSelected = row.__id === selectedRowId;
        const prevSection = index > 0 ? sortedRows[index - 1].__sectionTitle : undefined;
        const showSectionBanner = row.__sectionTitle && row.__sectionTitle !== prevSection;

        return (
          <React.Fragment key={row.__id}>
            {showSectionBanner && (
              <tr className="bg-cool-gray-10/70 border-y border-rao-grey/25">
                <td
                  colSpan={totalTableCols}
                  className="py-2 px-4 font-bold text-cool-gray-1 tracking-wider uppercase text-[11px] text-center"
                >
                  <span className="inline-flex items-center gap-2">
                    <span className="h-px w-6 bg-rao-grey/30" />
                    {row.__sectionTitle}
                    <span className="h-px w-6 bg-rao-grey/30" />
                  </span>
                </td>
              </tr>
            )}
            <tr
              onClick={() => {
                if (wasDraggedRef.current || isEditMode) return;
                setSelectedRowId(row.__id);
              }}
              onDoubleClick={canEdit() ? () => setIsEditMode(true) : undefined}
              className={`transition ${
                isSelected
                  ? 'bg-cool-gray-10/70 border-l-2 border-rao-orange'
                  : 'hover:bg-cool-gray-10/35'
              }`}
            >
              <td className="py-2.5 px-4 text-center font-mono text-cool-gray-4 align-middle">
                {row.__rowNumber}
              </td>
              <td className="py-2.5 px-4 text-center align-middle whitespace-nowrap">
                {row.checkMode === 'mock' && <strong className="text-brand-yellow">ДЕМО </strong>}
                <StatusBadge
                  status={row.checkStatus}
                  reason={row.meta.untestableReason}
                  errorMessage={row.errorMessage}
                  socketResults={row.socketResults}
                />
              </td>
              {group.columns.map((col) => {
                const val = row.rawValues[col.key];
                const isEndpoint = col.semanticRole === 'source' || col.semanticRole === 'destination';
                const isPort =
                  col.semanticRole === 'port_tcp' ||
                  col.semanticRole === 'port_udp' ||
                  col.semanticRole === 'port';
                const centered = isColumnCentered(col);

                return (
                  <td
                    key={col.key}
                    className={`py-2.5 px-3 min-w-35 max-w-md align-middle ${
                      centered ? 'text-center' : 'text-left'
                    }`}
                  >
                    {isEditMode ? (
                      <input
                        type="text"
                        value={String(val ?? '')}
                        onChange={(e) => updateCellValue(row, col.key, e.target.value)}
                        placeholder={col.headerTitle}
                        className="w-full px-2 py-1.5 bg-black/60 border border-rao-grey/20 rounded text-xs text-white focus:outline-none focus:border-brand-cyan"
                      />
                    ) : isEndpoint ? (
                      <EndpointCell value={val} />
                    ) : isPort ? (
                      <PortCell
                        value={val}
                        isTcp={col.semanticRole === 'port_tcp'}
                        isUdp={col.semanticRole === 'port_udp'}
                        dictionary={group.portDictionary}
                      />
                    ) : (
                      <span className="leading-relaxed">{String(val ?? '—')}</span>
                    )}
                  </td>
                );
              })}

              {/* Пустая ячейка под кнопкой "+ Столбец" в режиме редактирования */}
              {isEditMode && <td className="py-2.5 px-3" />}

              <td className="py-2.5 px-4 text-center align-middle" onClick={(e) => e.stopPropagation()}>
                <div className="inline-flex items-center gap-1">
                  <button
                    disabled={!canCheck() || !row.meta.isTestable || row.checkStatus === 'checking'}
                    onClick={() => checkRowMutation.mutate(row)}
                    title={row.meta.untestableReason || 'Проверить доступность правила'}
                    className="p-1.5 rounded-lg bg-cool-gray-10/50 hover:bg-brand-cyan text-cool-gray-1 hover:text-white border border-rao-grey/20 transition disabled:opacity-20 disabled:pointer-events-none"
                  >
                    <Play className="w-3.5 h-3.5 fill-current" />
                  </button>

                  {isEditMode && (
                    <button
                      onClick={() => deleteRowFromGroup(row)}
                      title="Удалить строку"
                      className="p-1.5 rounded-lg bg-cool-gray-10/50 hover:bg-brand-red text-cool-gray-4 hover:text-white border border-rao-grey/20 transition"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </td>
            </tr>
          </React.Fragment>
        );
      }}
    </VirtualRows>
  );
}

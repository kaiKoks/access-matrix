import type { DynamicMatrixRow, MatrixViewGroup } from '@/types/matrix';
function formatRowStatusForExcel(row: DynamicMatrixRow): string {
  const testableSockets = row.socketResults?.filter((s) => s.status !== 'untestable') || [];
  const total = row.socketResults?.length ?? 0; // Включая непроверенные соединения.
  const open = testableSockets.filter((s) => s.status === 'accessible').length;
  const countSuffix = total > 0 ? ` (${open}/${total})` : '';

  switch (row.checkStatus) {
    case 'partial':
      return `Частично доступно${countSuffix}`;
    case 'incomplete':
      return `Неполная проверка${countSuffix}`;
    case 'accessible':
      return `Доступен${countSuffix}`;
    case 'blocked':
      return `Закрыт${countSuffix}`;
    case 'error':
      return `Ошибка API${row.errorMessage ? `: ${row.errorMessage}` : ''}`;
    case 'untestable':
      return `Недоступно${row.meta.untestableReason ? ` (${row.meta.untestableReason})` : ''}`;
    case 'checking':
      return 'Выполняется проверка';
    default:
      return 'Не проверялось';
  }
}

export async function exportFilteredGroupsToExcel(
  groups: MatrixViewGroup[],
  customFileName?: string
): Promise<void> {
  const XLSX = await import('xlsx');
  const wb = XLSX.utils.book_new();
  const usedSheetNames = new Set<string>();

  groups.forEach((group, idx) => {
    const rawSheetName = `${group.systemName}_${group.sheetName}`
      .replace(/[\\/?*[\]:]/g, '_')
      .trim()
      .slice(0, 28);

    let safeSheetName = rawSheetName || `Sheet_${idx + 1}`;
    let counter = 2;
    while (usedSheetNames.has(safeSheetName)) {
      safeSheetName = `${rawSheetName.slice(0, 25)}_${counter++}`;
    }
    usedSheetNames.add(safeSheetName);

    const headers = [
      '№',
      'Статус доступа',
      ...group.columns.map((c) => c.headerTitle),
      'Результат проверки сокетов',
    ];

    const dataRows = group.rows.map((row) => {
      const socketSummary =
        row.socketResults && row.socketResults.length > 0
          ? row.socketResults
              .map((s) => {
                const stateLabel =
                  s.status === 'accessible'
                    ? 'OPEN (1)'
                    : s.status === 'untestable'
                      ? 'SKIPPED'
                      : 'CLOSED (0)';
                return `${s.protocol} ${s.destination}:${s.port} -> ${stateLabel}`;
              })
              .join('\n')
          : '—';

      return [
        row.__rowNumber,
        (row.checkMode === 'mock' ? 'ДЕМО · ' : '') + formatRowStatusForExcel(row),
        ...group.columns.map((col) => String(row.rawValues[col.key] ?? '')),
        socketSummary,
      ];
    });

    const ws = XLSX.utils.aoa_to_sheet([headers, ...dataRows]);
    ws['!cols'] = [{ wch: 6 }, { wch: 24 }, ...group.columns.map(() => ({ wch: 28 })), { wch: 42 }];

    XLSX.utils.book_append_sheet(wb, ws, safeSheetName);
  });

  const dateStamp = new Date().toISOString().slice(0, 10);
  const baseName = customFileName
    ? `${customFileName.trim().replace(/\.xlsx?$/i, '')}_${dateStamp}`
    : `access_matrix_export_${dateStamp}`;
  const fileName = `${baseName.replace(/[\\/?*[\]:"|<>]+/g, '_')}.xlsx`;
  XLSX.writeFile(wb, fileName);
}

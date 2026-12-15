import { BadRequestException, ConflictException } from '@nestjs/common';
import { object } from './catalog-storage.js';

export function checkVersion(actual: number, expected: unknown) {
  if (!Number.isSafeInteger(expected) || Number(expected) < 1)
    throw new BadRequestException('Укажите версию матрицы');
  if (actual !== expected)
    throw new ConflictException(
      'Матрица изменилась. Обновите каталог. Несохранённые правки можно экспортировать в Excel.',
    );
}

export function normalizeSheets(sheets: unknown, id: string, name: string) {
  if (!Array.isArray(sheets) || !sheets.length)
    throw new BadRequestException('Нет листов');
  const names = new Set<string>();
  return sheets.map((sheet: unknown) => {
    if (
      !object(sheet) ||
      typeof sheet.sheetName !== 'string' ||
      !sheet.sheetName.trim() ||
      names.has(sheet.sheetName) ||
      !Array.isArray(sheet.rows) ||
      !Array.isArray(sheet.columns) ||
      !sheet.columns.length ||
      !sheet.columns.every(
        (col: unknown) =>
          object(col) &&
          typeof col.key === 'string' &&
          typeof col.headerTitle === 'string' &&
          typeof col.semanticRole === 'string',
      )
    ) {
      throw new BadRequestException(
        'Неверная структура листа или повтор имени',
      );
    }
    const sheetName = sheet.sheetName;
    names.add(sheetName);
    const rows = sheet.rows.map((row: unknown, index: number) => {
      if (
        !object(row) ||
        !object(row.rawValues) ||
        !object(row.meta) ||
        !Array.isArray(row.meta.sources) ||
        !Array.isArray(row.meta.destinations) ||
        !row.meta.sources.every((v: unknown) => typeof v === 'string') ||
        !row.meta.destinations.every((v: unknown) => typeof v === 'string') ||
        !Array.isArray(row.meta.ports) ||
        !row.meta.ports.every(
          (v: unknown) =>
            object(v) &&
            (v.protocol === 'TCP' || v.protocol === 'UDP') &&
            Array.isArray(v.list) &&
            v.list.every((port: unknown) => typeof port === 'string'),
        ) ||
        typeof row.meta.isTestable !== 'boolean'
      ) {
        throw new BadRequestException(
          `Лист «${sheetName}», ошибка в строке ${index + 1}`,
        );
      }
      const { checkRequest: _request, ...data } = row;
      return {
        ...data,
        meta: row.meta,
        __id: `${id}_${sheetName}_${index + 1}`,
        __rowNumber: index + 1,
        __systemId: id,
        __systemName: name,
        __sheetName: sheetName,
        checkStatus: row.checkStatus === 'checking' ? 'idle' : row.checkStatus,
      };
    });
    return {
      ...sheet,
      rows,
      stats: {
        totalRows: rows.length,
        testableRows: rows.filter((row) => row.meta.isTestable).length,
      },
    };
  });
}

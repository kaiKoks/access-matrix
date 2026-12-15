import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import {
  DataSource,
  EntityManager,
  In,
  IsNull,
  QueryFailedError,
} from 'typeorm';
import { MatrixSystemEntity } from './entities/matrix-system.entity.js';
import { MatrixFolderEntity } from './entities/matrix-folder.entity.js';

export const initializing = new WeakSet<DataSource>();

function cleanName(value: unknown): string {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > 255) {
    throw new BadRequestException(
      'Укажите название длиной от 1 до 255 символов',
    );
  }
  return value.trim();
}

function folderId(value: unknown): string | null {
  if (value === null) return null;
  if (typeof value !== 'string' || !value.trim() || value.length > 128) {
    throw new BadRequestException('Некорректный идентификатор папки');
  }
  return value;
}

function object(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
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

@Injectable()
export class CatalogService {
  constructor(private readonly dataSource: DataSource) {}

  private async run<T>(
    action: (manager: EntityManager) => Promise<T>,
    write = false,
  ): Promise<T> {
    if (!this.dataSource.isInitialized || initializing.has(this.dataSource)) {
      throw new ServiceUnavailableException('База данных пока недоступна');
    }
    try {
      if (!write) return await action(this.dataSource.manager);
      return await this.dataSource.transaction(async (manager) => {
        // Все операции изменения дерева и проверка уникальности используют одну блокировку.
        await manager.query('SELECT pg_advisory_xact_lock(142793, 1)');
        return action(manager);
      });
    } catch (error) {
      const cause =
        error instanceof QueryFailedError ? error.driverError : error;
      const code = object(cause) ? String(cause.code) : '';
      if (/^(08|57P0|ECONN|ETIMEDOUT|EHOSTUNREACH|ENOTFOUND)/.test(code)) {
        throw new ServiceUnavailableException(
          'Потеряно соединение с базой данных',
        );
      }
      throw error;
    }
  }

  getAllFolders() {
    return this.run((m) =>
      m.find(MatrixFolderEntity, { order: { order: 'ASC', name: 'ASC' } }),
    );
  }

  private async requireFolder(m: EntityManager, id: string | null) {
    if (id !== null && !(await m.existsBy(MatrixFolderEntity, { id }))) {
      throw new NotFoundException('Папка не найдена');
    }
  }

  createFolder(name: string, parentId: string | null = null) {
    return this.run(async (m) => {
      await this.requireFolder(m, folderId(parentId));
      const now = new Date().toISOString();
      return m.save(MatrixFolderEntity, {
        id: randomUUID(),
        name: cleanName(name),
        parentId,
        order: 0,
        createdAt: now,
        updatedAt: now,
      });
    }, true);
  }

  updateFolder(
    id: string,
    update: { name?: string; parentId?: string | null; order?: number },
  ) {
    return this.run(async (m) => {
      const folder = await m.findOneBy(MatrixFolderEntity, { id });
      if (!folder) throw new NotFoundException('Папка не найдена');
      if (update.name !== undefined) folder.name = cleanName(update.name);
      if (update.order !== undefined) {
        if (
          !Number.isInteger(update.order) ||
          Math.abs(update.order) > 2147483647
        )
          throw new BadRequestException('Некорректный порядок папки');
        folder.order = update.order;
      }
      if (update.parentId !== undefined) {
        const parent = folderId(update.parentId);
        const parents = new Map(
          (await m.find(MatrixFolderEntity)).map((f) => [f.id, f.parentId]),
        );
        const seen = new Set([id]);
        let current = parent;
        while (current !== null) {
          if (seen.has(current))
            throw new BadRequestException('Циклическая вложенность папок');
          if (!parents.has(current))
            throw new NotFoundException('Родительская папка не найдена');
          seen.add(current);
          current = parents.get(current)!;
        }
        folder.parentId = parent;
      }
      folder.updatedAt = new Date().toISOString();
      return m.save(MatrixFolderEntity, folder);
    }, true);
  }

  deleteFolder(id: string, deleteContents = false) {
    return this.run(async (m) => {
      const folders = await m.find(MatrixFolderEntity);
      const target = folders.find((f) => f.id === id);
      if (!target) return { deleted: false, affectedMatrices: 0 };
      if (deleteContents) {
        const children = new Map<string, string[]>();
        for (const f of folders)
          if (f.parentId) {
            const list = children.get(f.parentId) ?? [];
            list.push(f.id);
            children.set(f.parentId, list);
          }
        const ids = new Set([id]);
        for (const key of ids)
          for (const child of children.get(key) ?? []) ids.add(child);
        const result = await m.delete(MatrixSystemEntity, {
          folderId: In([...ids]),
        });
        await m.delete(MatrixFolderEntity, { id: In([...ids]) });
        return { deleted: true, affectedMatrices: result.affected ?? 0 };
      }
      const updatedAt = new Date().toISOString();
      const names = await m.find(MatrixSystemEntity, {
        select: { name: true, folderId: true },
        where: [{ folderId: id }, { folderId: target.parentId ?? IsNull() }],
      });
      const existing = new Set(
        names.filter((s) => s.folderId !== id).map((s) => s.name.toLowerCase()),
      );
      if (
        names.some(
          (s) => s.folderId === id && existing.has(s.name.toLowerCase()),
        )
      ) {
        throw new ConflictException(
          'В родительской папке уже есть одноимённая матрица',
        );
      }
      const result = await m.update(
        MatrixSystemEntity,
        { folderId: id },
        { folderId: target.parentId, updatedAt, version: () => 'version + 1' },
      );
      await m.update(
        MatrixFolderEntity,
        { parentId: id },
        { parentId: target.parentId, updatedAt },
      );
      await m.delete(MatrixFolderEntity, { id });
      return { deleted: true, affectedMatrices: result.affected ?? 0 };
    }, true);
  }

  getAllSystems() {
    return this.run(async (m) =>
      (await m.find(MatrixSystemEntity)).map((system) => {
        system.sheets ??= [];
        return system;
      }),
    );
  }

  private async unique(
    m: EntityManager,
    name: string,
    parent: string | null,
    id: string,
  ) {
    const match = await m
      .createQueryBuilder(MatrixSystemEntity, 'matrix')
      .where('LOWER(matrix.name) = LOWER(:name)', { name })
      .andWhere('matrix.folderId IS NOT DISTINCT FROM :parent', { parent })
      .andWhere('matrix.id <> :id', { id })
      .getExists();
    if (match)
      throw new ConflictException(
        'В этой папке уже есть матрица с таким названием',
      );
  }

  saveSystem(
    name: string,
    sheets: unknown,
    parent?: string | null,
    id?: string,
    version?: number,
  ) {
    const title = cleanName(name);
    const key = id ?? randomUUID();
    const normalized = normalizeSheets(sheets, key, title);
    return this.run(async (m) => {
      const old = id
        ? await m.findOne(MatrixSystemEntity, {
            where: { id },
            select: { id: true, version: true, folderId: true },
          })
        : null;
      if (id && !old) throw new NotFoundException('Матрица удалена');
      if (old && old.version !== version)
        throw new ConflictException(
          'Матрица изменилась. Экспортируйте свои правки и обновите страницу',
        );
      const target =
        parent === undefined ? (old?.folderId ?? null) : folderId(parent);
      await this.requireFolder(m, target);
      await this.unique(m, title, target, key);
      const record = {
        id: key,
        name: title,
        folderId: target,
        version: (old?.version ?? 0) + 1,
        updatedAt: new Date().toISOString(),
        sheets: normalized,
      };
      await m.save(MatrixSystemEntity, record);
      return record;
    }, true);
  }

  moveSystem(id: string, target: string | null) {
    return this.run(async (m) => {
      const system = await m.findOneBy(MatrixSystemEntity, { id });
      if (!system) throw new NotFoundException('Матрица не найдена');
      await this.requireFolder(m, folderId(target));
      await this.unique(m, system.name, target, id);
      system.folderId = target;
      system.updatedAt = new Date().toISOString();
      system.version++;
      return m.save(MatrixSystemEntity, system);
    }, true);
  }

  deleteSystem(id: string) {
    return this.run(async (m) => {
      const result = await m.delete(MatrixSystemEntity, { id });
      return { deleted: (result.affected ?? 0) > 0 };
    }, true);
  }
}

import {
  BadRequestException,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { DataSource, EntityManager, QueryFailedError } from 'typeorm';
import { MatrixFolderEntity } from './entities/matrix-folder.entity.js';
export const initializing = new WeakSet<DataSource>();

export function cleanName(value: unknown): string {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > 255) {
    throw new BadRequestException(
      'Укажите название длиной от 1 до 255 символов',
    );
  }
  return value.trim();
}

export function folderId(value: unknown): string | null {
  if (value === null) return null;
  if (typeof value !== 'string' || !value.trim() || value.length > 128) {
    throw new BadRequestException('Некорректный идентификатор папки');
  }
  return value;
}

export function object(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

export abstract class CatalogStorage {
  constructor(private readonly dataSource: DataSource) {}

  protected async run<T>(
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

  protected async requireFolder(m: EntityManager, id: string | null) {
    if (id !== null && !(await m.existsBy(MatrixFolderEntity, { id }))) {
      throw new NotFoundException('Папка не найдена');
    }
  }
}

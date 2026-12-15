import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { DataSource, In, IsNull } from 'typeorm';
import {
  CatalogStorage,
  cleanName,
  folderId,
  object,
} from './catalog-storage.js';
import { MatrixFolderEntity } from './entities/matrix-folder.entity.js';
import { MatrixSystemEntity } from './entities/matrix-system.entity.js';

@Injectable()
export class FoldersService extends CatalogStorage {
  constructor(source: DataSource) {
    super(source);
  }

  getAllFolders() {
    return this.run((m) =>
      m.find(MatrixFolderEntity, { order: { order: 'ASC', name: 'ASC' } }),
    );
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

  deleteFolder(id: string, deleteContents: boolean, versions: unknown) {
    return this.run(async (m) => {
      const folders = await m.find(MatrixFolderEntity);
      const target = folders.find((f) => f.id === id);
      if (!target) return { deleted: false, affectedMatrices: 0 };
      const verifySnapshot = async (ids: string[]) => {
        if (!object(versions))
          throw new BadRequestException('Не указаны версии матриц папки');
        const affected = await m.find(MatrixSystemEntity, {
          select: { id: true, version: true },
          where: { folderId: In(ids) },
        });
        if (
          affected.length !== Object.keys(versions).length ||
          affected.some((item) => versions[item.id] !== item.version)
        ) {
          throw new ConflictException(
            'Содержимое папки изменилось. Обновите каталог перед удалением.',
          );
        }
      };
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
        await verifySnapshot([...ids]);
        const result = await m.delete(MatrixSystemEntity, {
          folderId: In([...ids]),
        });
        await m.delete(MatrixFolderEntity, { id: In([...ids]) });
        return { deleted: true, affectedMatrices: result.affected ?? 0 };
      }
      await verifySnapshot([id]);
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
}

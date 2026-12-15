import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { DataSource, EntityManager } from 'typeorm';
import { MatrixSystemEntity } from './entities/matrix-system.entity.js';
import { CatalogStorage, cleanName, folderId } from './catalog-storage.js';
import { checkVersion, normalizeSheets } from './matrix-validation.js';

@Injectable()
export class CatalogService extends CatalogStorage {
  constructor(source: DataSource) {
    super(source);
  }

  listSummaries() {
    return this.run((m) =>
      m.query(`
      SELECT id, name, "folderId", "updatedAt", version,
        (SELECT COALESCE(SUM(jsonb_array_length(sheet->'rows')), 0)::int
           FROM jsonb_array_elements(sheets) AS sheet) AS "rowCount"
      FROM matrix_systems ORDER BY name, id
    `),
    );
  }

  getSystem(id: string) {
    return this.run(async (m) => {
      const item = await m.findOneBy(MatrixSystemEntity, { id });
      if (!item) throw new NotFoundException('Матрица не найдена');
      item.sheets ??= [];
      return item;
    });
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
      if (old) checkVersion(old.version, version);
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

  moveSystem(id: string, target: string | null, version: number) {
    return this.run(async (m) => {
      const system = await m.findOneBy(MatrixSystemEntity, { id });
      if (!system) throw new NotFoundException('Матрица не найдена');
      checkVersion(system.version, version);
      await this.requireFolder(m, folderId(target));
      await this.unique(m, system.name, target, id);
      system.folderId = target;
      system.updatedAt = new Date().toISOString();
      system.version++;
      return m.save(MatrixSystemEntity, system);
    }, true);
  }

  deleteSystem(id: string, version: number) {
    return this.run(async (m) => {
      const current = await m.findOne(MatrixSystemEntity, {
        where: { id },
        select: { id: true, version: true },
      });
      if (!current) throw new NotFoundException('Матрица уже удалена');
      checkVersion(current.version, version);
      const result = await m.delete(MatrixSystemEntity, { id, version });
      if (!result.affected) throw new ConflictException('Матрица изменилась');
      return { deleted: (result.affected ?? 0) > 0 };
    }, true);
  }
}

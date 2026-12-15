import type { DataSource } from 'typeorm';
import { vi } from 'vitest';
import { FoldersService } from './folders.service.js';
import { normalizeSheets } from './matrix-validation.js';
import { CatalogService } from './catalog.service.js';

const sheet = {
  sheetName: 'Основной',
  columns: [{ key: 'id', headerTitle: 'ID', semanticRole: 'index' }],
  rows: [],
};

function fixture() {
  const builder = {
    where: vi.fn().mockReturnThis(),
    andWhere: vi.fn().mockReturnThis(),
    getExists: vi.fn().mockResolvedValue(false),
  };
  const manager = {
    query: vi.fn(),
    createQueryBuilder: () => builder,
    save: vi.fn(),
    existsBy: vi.fn().mockResolvedValue(true),
    findOne: vi.fn(),
    findOneBy: vi.fn(),
    find: vi.fn(),
    update: vi.fn(),
    delete: vi.fn().mockResolvedValue({ affected: 1 }),
  };
  const db = {
    isInitialized: true,
    manager,
    transaction: vi.fn((work: (m: typeof manager) => unknown) => work(manager)),
  };
  return {
    folders: new FoldersService(db as unknown as DataSource),
    service: new CatalogService(db as unknown as DataSource),
    manager,
    db,
    builder,
  };
}

describe('Каталог', () => {
  it('создание не перезаписывает матрицу другой папки', async () => {
    const { service, manager, builder } = fixture();
    const a = await service.saveSystem('Test', [sheet], 'A');
    const b = await service.saveSystem('test', [sheet], 'B');
    expect(a.id).not.toBe(b.id);
    expect(builder.andWhere).toHaveBeenCalledWith(
      expect.stringContaining('folderId'),
      { parent: 'B' },
    );
    expect(manager.save).toHaveBeenCalledTimes(2);
  });
  it('отклоняет дубликат и устаревшую версию', async () => {
    const { service, manager, builder } = fixture();
    builder.getExists.mockResolvedValueOnce(true);
    await expect(service.saveSystem('Test', [sheet])).rejects.toMatchObject({
      status: 409,
    });
    manager.findOne.mockResolvedValue({ id: 'm', version: 4, folderId: null });
    await expect(
      service.saveSystem('Test', [sheet], null, 'm', 3),
    ).rejects.toMatchObject({ status: 409 });
    expect(manager.save).not.toHaveBeenCalled();
    expect(
      await service.saveSystem('Test', [sheet], null, 'm', 4),
    ).toMatchObject({ id: 'm', version: 5 });
  });
  it('оставляет пустой лист в каталоге', async () => {
    const { service, manager } = fixture();
    const item = await service.saveSystem('Test', [sheet]);
    manager.find.mockResolvedValue([item]);
    expect((await service.getAllSystems())[0].sheets[0].rows).toEqual([]);
  });
  it('не принимает повреждённый лист', () => {
    expect(() =>
      normalizeSheets([{ ...sheet, rows: [null] }], '1', 'Test'),
    ).toThrow();
  });
  it('возвращает 503, когда БД не готова', async () => {
    const { service, folders, db } = fixture();
    db.isInitialized = false;
    await expect(service.getAllSystems()).rejects.toMatchObject({
      status: 503,
    });
    await expect(folders.getAllFolders()).rejects.toMatchObject({
      status: 503,
    });
  });
  it('проверяет циклы и существование родителя', async () => {
    const { folders, manager } = fixture();
    manager.findOneBy.mockResolvedValue({ id: 'a' });
    manager.find.mockResolvedValue([{ id: 'b', parentId: 'a' }]);
    await expect(
      folders.updateFolder('a', { parentId: 'b' }),
    ).rejects.toMatchObject({ status: 400 });
    await expect(
      folders.updateFolder('a', { parentId: 'x' }),
    ).rejects.toMatchObject({ status: 404 });
  });
  it('удаляет всё поддерево в одной транзакции', async () => {
    const { folders, db, manager } = fixture();
    manager.find
      .mockResolvedValueOnce([
        { id: 'a', parentId: null },
        { id: 'b', parentId: 'a' },
      ])
      .mockResolvedValueOnce([]);
    await folders.deleteFolder('a', true, {});
    expect(db.transaction).toHaveBeenCalledTimes(1);
    expect(manager.delete.mock.calls[0][1].folderId.value).toEqual(['a', 'b']);
    expect(manager.delete.mock.calls[1][1].id.value).toEqual(['a', 'b']);
  });
});

describe('Конкурентное редактирование', () => {
  it('проверяет версию перед удалением', async () => {
    const { service, manager } = fixture();
    manager.findOne.mockResolvedValue({ id: 'm', version: 7 });
    await expect(service.deleteSystem('m', 6)).rejects.toMatchObject({
      status: 409,
    });
    await expect(service.deleteSystem('m', NaN)).rejects.toMatchObject({
      status: 400,
    });
    expect(manager.delete).not.toHaveBeenCalled();
    await expect(service.deleteSystem('m', 7)).resolves.toEqual({
      deleted: true,
    });
    expect(manager.delete.mock.calls[0][1]).toEqual({ id: 'm', version: 7 });
  });
  it('отклоняет старую версию при перемещении и увеличивает актуальную', async () => {
    const { service, manager } = fixture();
    manager.findOneBy.mockResolvedValue({
      id: 'm',
      version: 2,
      name: 'A',
      folderId: null,
    });
    await expect(service.moveSystem('m', 'folder', 1)).rejects.toMatchObject({
      status: 409,
    });
    expect(manager.save).not.toHaveBeenCalled();
    await service.moveSystem('m', 'folder', 2);
    expect(manager.save.mock.calls[0][1]).toMatchObject({
      folderId: 'folder',
      version: 3,
    });
  });
  it.each([true, false])(
    'не удаляет папку при изменении состава или версии, каскад %s',
    async (cascade) => {
      const { folders, manager } = fixture();
      manager.find
        .mockResolvedValueOnce([{ id: 'a', parentId: null }])
        .mockResolvedValueOnce([{ id: 'm', version: 2 }]);
      await expect(
        folders.deleteFolder('a', cascade, { m: 1 }),
      ).rejects.toMatchObject({ status: 409 });
      expect(manager.delete).not.toHaveBeenCalled();
      expect(manager.update).not.toHaveBeenCalled();
    },
  );
  it('загружает один документ по id, без чтения остальных', async () => {
    const { service, manager } = fixture();
    manager.findOneBy.mockResolvedValueOnce({ id: 'm', sheets: [sheet] });
    expect(await service.getSystem('m')).toMatchObject({
      id: 'm',
      sheets: [sheet],
    });
    expect(manager.find).not.toHaveBeenCalled();
    await expect(service.getSystem('x')).rejects.toMatchObject({ status: 404 });
  });
});

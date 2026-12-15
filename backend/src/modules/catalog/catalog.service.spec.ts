import type { DataSource } from 'typeorm';
import { vi } from 'vitest';
import { CatalogService, normalizeSheets } from './catalog.service.js';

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
    const { service, db } = fixture();
    db.isInitialized = false;
    await expect(service.getAllSystems()).rejects.toMatchObject({
      status: 503,
    });
    await expect(service.getAllFolders()).rejects.toMatchObject({
      status: 503,
    });
  });
  it('проверяет циклы и существование родителя', async () => {
    const { service, manager } = fixture();
    manager.findOneBy.mockResolvedValue({ id: 'a' });
    manager.find.mockResolvedValue([{ id: 'b', parentId: 'a' }]);
    await expect(
      service.updateFolder('a', { parentId: 'b' }),
    ).rejects.toMatchObject({ status: 400 });
    await expect(
      service.updateFolder('a', { parentId: 'x' }),
    ).rejects.toMatchObject({ status: 404 });
  });
  it('удаляет всё поддерево в одной транзакции', async () => {
    const { service, db, manager } = fixture();
    manager.find.mockResolvedValue([
      { id: 'a', parentId: null },
      { id: 'b', parentId: 'a' },
    ]);
    await service.deleteFolder('a', true);
    expect(db.transaction).toHaveBeenCalledTimes(1);
    expect(manager.delete.mock.calls[0][1].folderId.value).toEqual(['a', 'b']);
    expect(manager.delete.mock.calls[1][1].id.value).toEqual(['a', 'b']);
  });
});

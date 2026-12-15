import { test } from 'node:test';
import assert from 'node:assert/strict';
import { changedKeys, records, recover } from '../src/store/draftStorage.ts';
import { selectScope, buildVisibleMatrixGroups } from '../src/utils/matrixFilter.ts';

const row = { __id: 'a', meta: { isTestable: true }, checkStatus: 'checking', checkRequest: 5 };
const sheet = { sheetName: 'Лист', columns: [], rows: [row] };
const item = { id: 'm', name: 'Test', folderId: 'c', version: 7, sheets: [sheet] };
const state = { draftName: 'Новая', draftFolderId: 'b', draftSheets: [sheet], edits: { m: item } };

test('восстановление черновика и правок не запускает старую проверку и сохраняет версию', () => {
  const snapshot = recover([...records(state).values()]);
  assert.equal(snapshot.draftName, 'Новая');
  assert.equal(snapshot.draftFolderId, 'b');
  assert.equal(snapshot.edits.m.version, 7);
  assert.equal(snapshot.edits.m.sheets[0].rows[0].checkStatus, 'idle');
  assert.equal(snapshot.draftSheets[0].rows[0].checkRequest, undefined);
});

test('автосохранение меняет только затронутые документы и удаляет сохранённые', () => {
  const initial = records(state);
  assert.deepEqual(changedKeys(initial, records(state)), []);
  assert.deepEqual(changedKeys(initial, records({ ...state, draftName: '2' })), ['DRAFT']);
  assert.deepEqual(changedKeys(initial, records({ ...state, edits: {} })), ['m']);
  assert.deepEqual(changedKeys(initial, records({ ...state, draftSheets: [] })), ['DRAFT']);
  assert.deepEqual(changedKeys(initial, records({ ...state, edits: { m: { ...item, version: 8 } } })), [
    'm',
  ]);
});

test('выбор одной матрицы, подпапок и поиск по названию', () => {
  const folders = [
    { id: 'b', parentId: null },
    { id: 'c', parentId: 'b' },
  ];
  const systems = [item, { ...item, id: 'm2', folderId: null, name: 'Other' }];
  assert.deepEqual(selectScope(systems, folders, 'ALL', 'm', []), [item]);
  assert.deepEqual(selectScope(systems, folders, 'b', 'ALL', []), [item]);
  assert.deepEqual(selectScope(systems, folders, 'ALL', 'ALL', ['test']), [item]);
  assert.deepEqual(selectScope(systems, folders, 'ALL', 'DRAFT', []), []);
});

test('при отсутствии фильтров большой лист отображается без копирования строк', () => {
  const rows = Array.from({ length: 10000 }, (_, i) => ({ ...row, __id: String(i) }));
  const groups = buildVisibleMatrixGroups({
    catalog: [{ ...item, sheets: [{ ...sheet, rows }] }],
    activeSystemId: 'm',
    activeSheetIndex: 0,
    searchQuery: '',
    statusFilter: 'all',
  });
  assert.equal(groups[0].rows, rows);
});

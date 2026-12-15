import test from 'node:test';
import assert from 'node:assert/strict';
import { recomputeRowMeta } from '../src/services/excelParser.ts';
import { withMeta } from '../src/utils/rowState.ts';

const columns = ['source', 'destination', 'port'].map(key => ({ key, semanticRole: key }));
const meta = recomputeRowMeta({source:'a',destination:'b',port:'TCP/443, UDP/53'}, columns);

test('разные протоколы в одной ячейке', () => {
  assert.deepEqual(meta.ports.map(p => [p.protocol,p.list]), [['TCP',['443']],['UDP',['53']]]);
});

test('правка правила отменяет старую проверку и убирает результаты', () => {
  const row = {meta, checkStatus:'accessible',socketResults:[{}],checkRequest:5,
    checkLog:'old',lastCheckedAt:'12:00',checkMode:'mock',errorMessage:'old'};
  const result = withMeta(row,{...meta,destinations:['c']});
  assert.equal(result.checkStatus,'idle');
  for (const key of ['socketResults','checkRequest','checkLog','lastCheckedAt','checkMode','errorMessage']) {
    assert.equal(result[key],undefined);
  }
  assert.equal(withMeta(row,{...meta,isTestable:false}).checkStatus,'untestable');
  assert.equal(withMeta(row,{...meta}).checkStatus,'accessible');
});

import { getDescendantFolderIds, getFolderPath } from '../src/utils/folderTree.ts';
import { createBlankMatrixSheet } from '../src/services/excelParser.ts';

test('обход старых циклических папок завершается', () => {
  const folders = [{id:'a',parentId:'b'}, {id:'b',parentId:'a'}];
  assert.deepEqual(getDescendantFolderIds(folders,'a'),['b']);
  assert.equal(getFolderPath(folders,'b').length,2);
});

test('новая матрица не содержит готовых сетевых правил', () => {
  const row = createBlankMatrixSheet().rows[0];
  assert.equal(row.meta.isTestable,false);
  assert.deepEqual(row.meta.destinations,[]);
});

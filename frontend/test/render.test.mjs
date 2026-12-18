import { fileURLToPath } from 'node:url';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';
import react from '@vitejs/plugin-react';

async function createTestServer() {
  const vite = await createServer({
    configFile: false,
    envDir: false,
    plugins: [react()],
    resolve: { alias: { '@': fileURLToPath(new URL('../src', import.meta.url)) } },
    server: { middlewareMode: true, hmr: false, watch: null },
    optimizeDeps: { noDiscovery: true },
  });
  return vite;
}

test('статус учитывает пропуски в знаменателе и отличает их от закрытых связок', async () => {
  const vite = await createTestServer();
  try {
    const { StatusBadge } = await vite.ssrLoadModule('/src/components/StatusBadge.tsx');
    const render = (status, ...results) => renderToStaticMarkup(createElement(StatusBadge, {
      status, socketResults: results.map(status => ({ status })),
    }));
    const mixed = render('incomplete', 'accessible', 'blocked', ...Array(14).fill('untestable'));
    assert.match(mixed, /Доступно 1\/16/);
    assert.match(mixed, /brand-yellow/);
    assert.match(render('untestable', 'untestable'), /Нет данных/);
    assert.match(render('blocked', 'blocked'), /brand-red/);
    assert.match(render('accessible', 'accessible'), /brand-green/);
  } finally {
    await vite.close();
  }
});

test('виртуализация листа из 10 000 строк при первом рендере', async () => {
  const vite = await createTestServer();
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } });
  try {
    const { VirtualRows } = await vite.ssrLoadModule('/src/components/VirtualRows.tsx');
    const rendered = [];
    const html = renderToStaticMarkup(
      createElement(
        'table',
        null,
        createElement(VirtualRows, { count: 10000, columns: 3 }, (index) => {
          rendered.push(index);
          return createElement('tr', { key: index }, createElement('td', null, 'Строка ' + index));
        })
      )
    );
    assert.equal(rendered.length, 32);
    assert.ok(html.includes('Строка 31'));
    assert.ok(!html.includes('Строка 32'));
    assert.equal(html.match(/aria-hidden="true"/g).length, 312);
    const { CatalogProvider } = await vite.ssrLoadModule('/src/hooks/CatalogProvider.tsx');
    const { MatrixTable } = await vite.ssrLoadModule('/src/components/MatrixTable.tsx');
    const { Toolbar } = await vite.ssrLoadModule('/src/components/Toolbar.tsx');
    const { matrixKey, CATALOG_QUERY_KEY, FOLDERS_QUERY_KEY } = await vite.ssrLoadModule(
      '/src/hooks/catalogCache.ts'
    );
    const { useMatrixStore } = await vite.ssrLoadModule('/src/store/useMatrixStore.ts');

    const systems = Array.from({ length: 10 }, (_, i) => ({
      id: 'm' + i,
      name: 'Test-' + i,
      folderId: null,
      rowCount: 10000,
      version: 1,
      sheets: [],
    }));
    client.setQueryData(CATALOG_QUERY_KEY, systems);
    client.setQueryData(FOLDERS_QUERY_KEY, []);
    const rows = Array.from({ length: 10000 }, (_, i) => ({
      __id: 'm0_' + i,
      __systemId: 'm0',
      __sheetName: 'Sheet',
      __rowNumber: i + 1,
      checkStatus: 'untestable',
      rawValues: { x: 'Row-' + i },
      meta: { sources: [], destinations: [], ports: [], isTestable: false },
    }));
    const system = {
      ...systems[0],
      sheets: [
        {
          sheetName: 'Sheet',
          rows,
          columns: [{ key: 'x', headerTitle: 'Column X', semanticRole: 'other' }],
          portDictionary: {},
        },
      ],
    };
    client.setQueryData(matrixKey('m0', 1), system);
    const render = () =>
      renderToStaticMarkup(
        createElement(
          QueryClientProvider,
          { client },
          createElement(CatalogProvider, null, createElement(Toolbar), createElement(MatrixTable))
        )
      );
    const markup = render();
    assert.ok(!markup.includes('Добавить правило доступа'));
    assert.ok(!markup.includes('Редактировать'));
    assert.ok(markup.includes('Row-31') && !markup.includes('Row-32'));
    assert.equal(client.getQueryCache().findAll({ queryKey: ['matrix'] }).length, 6);
    const { updateRow } = await vite.ssrLoadModule('/src/hooks/useMatrixEditor.ts');
    updateRow(client, rows[0], (row) => ({ ...row, rawValues: { x: 'Edited' } }), true);
    const edit = useMatrixStore.getState().edits.m0;
    assert.equal(edit.sheets[0].rows[0].rawValues.x, 'Edited');
    assert.equal(edit.version, 1);
    assert.equal(client.getQueryData(matrixKey('m0', 1)).sheets[0].rows[0].rawValues.x, 'Row-0');
    useMatrixStore.getState().selectSystem('m1');
    assert.equal(useMatrixStore.getState().edits.m0, edit);
  } finally {
    client.clear();
    await vite.close();
  }
});

test('сводка показывает одну проверенную связку из восьми и исполнителя', async () => {
  const vite = await createTestServer();
  const client = new QueryClient();
  try {
    const { RowDetailDrawer } = await vite.ssrLoadModule('/src/components/RowDetailDrawer.tsx');
    const { CatalogProvider } = await vite.ssrLoadModule('/src/hooks/CatalogProvider.tsx');
    const { useMatrixStore } = await vite.ssrLoadModule('/src/store/useMatrixStore.ts');
    const row = {
      __id: 'example', meta: { isTestable: true }, checkStatus: 'incomplete',
      socketResults: Array.from({ length: 8 }, (_, id) => ({
        id, protocol: 'TCP', port: '80', source: 'a', destination: 'b',
        status: id ? 'untestable' : 'blocked', lastclock: 3600,
        executor: { host: 'agent', ip: '192.0.2.1' },
      })),
    };
    Object.assign(useMatrixStore.getInitialState(), {
      activeSystemId: 'DRAFT', selectedRowId: row.__id, draftSheets: [{ rows: [row] }],
    });
    const markup = renderToStaticMarkup(createElement(QueryClientProvider, { client },
      createElement(CatalogProvider, null, createElement(RowDetailDrawer))));
    assert.ok(markup.includes('Проверено 1 из 8'));
    assert.ok(markup.includes('agent (192.0.2.1)'));
    assert.equal(markup.match(/aria-pressed=/g)?.length, 4);
  } finally {
    client.clear();
    await vite.close();
  }
});

import { createContext, useContext, useState, useEffect } from 'react';
import { useQueries, useQuery, useQueryClient } from '@tanstack/react-query';
import { fetchCatalogFromBackend, fetchMatrix } from '@/services/catalogApi';
import { useMatrixStore } from '@/store/useMatrixStore';
import { parseSearchInput, selectScope, buildVisibleMatrixGroups } from '@/utils/matrixFilter';
import { CATALOG_QUERY_KEY, matrixKey } from './catalogCache';
import { useFoldersQuery } from './useFolders';

const PAGE_SIZE = 6;

export function useCatalogView() {
  const client = useQueryClient();
  const summary = useQuery({
    queryKey: CATALOG_QUERY_KEY,
    queryFn: fetchCatalogFromBackend,
    retry: 1,
    refetchOnWindowFocus: true,
    staleTime: 30000,
  });
  const foldersQuery = useFoldersQuery();
  const folders = foldersQuery.data ?? [];
  const activeSystemId = useMatrixStore((s) => s.activeSystemId);
  const activeFolderId = useMatrixStore((s) => s.activeFolderId);
  const draftName = useMatrixStore((s) => s.draftName);
  const draftSheets = useMatrixStore((s) => s.draftSheets);
  const activeSheetIndex = useMatrixStore((s) => s.activeSheetIndex);
  const searchQuery = useMatrixStore((s) => s.searchQuery);
  const statusFilter = useMatrixStore((s) => s.statusFilter);
  const edits = useMatrixStore((s) => s.edits);
  const metadata = summary.data ?? [];
  const ids = new Set(metadata.map((m) => m.id));
  const all = [...metadata, ...Object.values(edits).filter((m) => !ids.has(m.id))];
  const { matrixTags } = parseSearchInput(searchQuery);
  const scope = selectScope(all, folders, activeFolderId, activeSystemId, matrixTags);
  const scopeKey = JSON.stringify([activeSystemId, activeFolderId, matrixTags]);
  const [page, setPage] = useState({ key: scopeKey, limit: PAGE_SIZE, expand: false });
  const limit = page.key === scopeKey ? page.limit : PAGE_SIZE;
  const loadAll = page.key === scopeKey && page.expand;
  const expand = loadAll || !!searchQuery.trim() || statusFilter !== 'all';
  const visible = scope.slice(0, limit);
  const requested = visible.filter((m) => !edits[m.id]);
  const details = useQueries({
    queries: requested.map(({ id, version }) => ({
      queryKey: matrixKey(id, version),
      queryFn: async ({ signal }: { signal: AbortSignal }) => {
        const matrix = await fetchMatrix(id, signal);
        if (matrix.version !== version) {
          void client.invalidateQueries({ queryKey: CATALOG_QUERY_KEY });
          throw new Error('Матрица изменилась во время загрузки');
        }
        return matrix;
      },
      retry: 1,
      staleTime: Infinity,
      gcTime: 120000,
      structuralSharing: false,
    })),
  });
  const loaded = new Map(details.map((q, i) => [requested[i].id, q.data]));
  const data = all.map((m) => edits[m.id] ?? loaded.get(m.id) ?? m);
  const error = summary.error ?? foldersQuery.error ?? details.find((q) => q.error)?.error;
  const waiting = details.some((q) => q.isPending);
  const more = scope.length > limit;
  useEffect(() => {
    if (expand && more && !waiting && !error) {
      const timer = window.setTimeout(
        () => setPage({ key: scopeKey, limit: limit + PAGE_SIZE, expand: loadAll }),
        40
      );
      return () => window.clearTimeout(timer);
    }
  }, [scopeKey, limit, loadAll, expand, more, waiting, error]);
  const visibleIds = new Set(visible.map((m) => m.id));
  const groups = buildVisibleMatrixGroups({
    catalog: data.filter((m) => visibleIds.has(m.id)),
    folders,
    activeFolderId,
    activeSystemId,
    draftName,
    draftSheets,
    activeSheetIndex,
    searchQuery,
    statusFilter,
  });
  const isLoading =
    !groups.length &&
    (summary.isPending || foldersQuery.isPending || waiting || (expand && more && !error));
  return {
    data,
    groups,
    error,
    isError: !!error,
    isLoading,
    incomplete: more || waiting || !!error || isLoading,
    staleEdits: new Set(
      metadata
        .filter((item) => edits[item.id] && edits[item.id].version !== item.version)
        .map((item) => item.id)
    ),
    more,
    waiting,
    total: scope.length,
    shown: visible.length,
    loadMore: (everything = false) =>
      setPage({ key: scopeKey, limit: limit + PAGE_SIZE, expand: everything }),
    refetch: async () => {
      await Promise.all([
        summary.refetch(),
        foldersQuery.refetch(),
        ...details.filter((d) => d.isError).map((d) => d.refetch()),
      ]);
    },
  };
}

export const CatalogContext = createContext<ReturnType<typeof useCatalogView> | null>(null);
export function useCatalogQuery() {
  const view = useContext(CatalogContext);
  if (!view) throw new Error('CatalogProvider отсутствует');
  return view;
}

import type { QueryClient } from '@tanstack/react-query';
import type { SavedMatrixSystem } from '@/types/matrix';
import { ApiError } from '@/services/http';
import { useMatrixStore } from '@/store/useMatrixStore';

export const CATALOG_QUERY_KEY = ['matrix-catalog'] as const;
export const FOLDERS_QUERY_KEY = ['matrix-folders'] as const;

export const matrixKey = (id: string, version: number) => ['matrix', id, version] as const;

export function cacheMatrix(client: QueryClient, item: SavedMatrixSystem) {
  client.setQueryData(matrixKey(item.id, item.version), item);
  const summary = {
    ...item,
    sheets: [],
    rowCount: item.sheets.reduce((n, sh) => n + sh.rows.length, 0),
  };
  client.setQueryData<SavedMatrixSystem[]>(CATALOG_QUERY_KEY, (old = []) =>
    old.some((s) => s.id === item.id)
      ? old.map((s) => (s.id === item.id ? summary : s))
      : [...old, summary]
  );
}

export function reportMutationError(client: QueryClient, error: Error) {
  useMatrixStore.getState().setUiError(error.message);
  if (error instanceof ApiError && [404, 409].includes(error.status)) {
    void client.invalidateQueries({ queryKey: CATALOG_QUERY_KEY });
    void client.invalidateQueries({ queryKey: FOLDERS_QUERY_KEY });
  }
}

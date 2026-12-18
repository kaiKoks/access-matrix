import { apiFetch } from './auth';
import { recomputeRowMeta } from './excelParser';
import { resetCheck, withMeta } from '../utils/rowState';
import type { MatrixFolder, ParsedMatrixSheet, SavedMatrixSystem } from '@/types/matrix';

import { API_BASE, handleApiResponse } from './http';
export async function fetchFoldersFromBackend(): Promise<MatrixFolder[]> {
  const res = await apiFetch(`${API_BASE}/catalog/folders`);
  return await handleApiResponse<MatrixFolder[]>(res);
}

export async function createFolderOnBackend(
  name: string,
  parentId?: string | null
): Promise<MatrixFolder> {
  const res = await apiFetch(`${API_BASE}/catalog/folders`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name, parentId: parentId ?? null }),
  });
  return await handleApiResponse<MatrixFolder>(res);
}

export async function updateFolderOnBackend(
  id: string,
  data: { name?: string; parentId?: string | null; order?: number }
): Promise<MatrixFolder> {
  const res = await apiFetch(`${API_BASE}/catalog/folders/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  });
  return await handleApiResponse<MatrixFolder>(res);
}

export async function deleteFolderOnBackend(
  id: string,
  versions: Record<string, number>,
  deleteContents = false
): Promise<{ deleted: boolean; affectedMatrices: number }> {
  const query = deleteContents ? '?deleteContents=true' : '';
  const res = await apiFetch(`${API_BASE}/catalog/folders/${encodeURIComponent(id)}${query}`, {
    method: 'DELETE',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ versions }),
  });
  return await handleApiResponse<{ deleted: boolean; affectedMatrices: number }>(res);
}

export async function moveSystemOnBackend(
  systemId: string,
  version: number,
  folderId: string | null
): Promise<SavedMatrixSystem> {
  const res = await apiFetch(`${API_BASE}/catalog/${encodeURIComponent(systemId)}/move`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ version, folderId: folderId ?? null }),
  });
  return await handleApiResponse<SavedMatrixSystem>(res);
}

export async function fetchCatalogFromBackend({
  signal,
}: {
  signal: AbortSignal;
}): Promise<SavedMatrixSystem[]> {
  const res = await apiFetch(`${API_BASE}/catalog?view=summary`, { signal });
  const systems = await handleApiResponse<Omit<SavedMatrixSystem, 'sheets'>[]>(res);
  return systems.map((system) => ({ ...system, sheets: [] }));
}

export async function fetchMatrix(id: string, signal: AbortSignal): Promise<SavedMatrixSystem> {
  const res = await apiFetch(`${API_BASE}/catalog/${encodeURIComponent(id)}`, { signal });
  const system = await handleApiResponse<SavedMatrixSystem>(res);
  return normalizeMatrix(system);
}

export function normalizeMatrix(system: SavedMatrixSystem): SavedMatrixSystem {
  return {
    ...system,
    sheets: system.sheets.map((sheet) => ({
      ...sheet,
      rows: sheet.rows.map((row) => {
        const updated = withMeta(row, recomputeRowMeta(row.rawValues, sheet.columns));
        return !updated.checkMode || updated.checkStatus === 'checking' ? resetCheck(updated) : updated;
      }),
    })),
  };
}

export async function saveSystemToBackend(
  name: string,
  sheets: ParsedMatrixSheet[],
  folderId?: string | null,
  id?: string,
  version?: number
): Promise<SavedMatrixSystem> {
  const path = id ? '/' + encodeURIComponent(id) : '';
  const res = await apiFetch(`${API_BASE}/catalog${path}`, {
    method: id ? 'PATCH' : 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name, sheets, folderId, version }),
  });
  return await handleApiResponse<SavedMatrixSystem>(res);
}

export async function deleteSystemFromBackend(id: string, version: number): Promise<void> {
  const res = await apiFetch(`${API_BASE}/catalog/${encodeURIComponent(id)}?version=${version}`, {
    method: 'DELETE',
  });
  if (!res.ok) {
    await handleApiResponse(res);
  }
}

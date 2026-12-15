import type { SavedMatrixSystem, ParsedMatrixSheet } from '../types/matrix';
import { resetCheck } from '../utils/rowState.ts';

export interface DraftRecord {
  id: string;
  name: string;
  folderId: string | null;
  sheets: ParsedMatrixSheet[];
  version: number;
  updatedAt: string;
}
export interface EditorSnapshot {
  draftName: string;
  draftSheets: ParsedMatrixSheet[];
  draftFolderId: string | null;
  edits: Record<string, SavedMatrixSystem>;
}

export function records(state: EditorSnapshot) {
  const values = new Map<string, DraftRecord>(Object.entries(state.edits));
  if (state.draftSheets.length) {
    values.set('DRAFT', {
      id: 'DRAFT',
      version: 0,
      updatedAt: '',
      name: state.draftName,
      sheets: state.draftSheets,
      folderId: state.draftFolderId,
    });
  }
  return values;
}

export function recover(items: DraftRecord[]): EditorSnapshot {
  const result: EditorSnapshot = { draftName: '', draftSheets: [], draftFolderId: null, edits: {} };
  for (const item of items) {
    const sheets = item.sheets.map((sheet) => ({
      ...sheet,
      rows: sheet.rows.map((row) => (row.checkStatus === 'checking' ? resetCheck(row) : row)),
    }));
    if (item.id === 'DRAFT') {
      result.draftName = item.name;
      result.draftFolderId = item.folderId;
      result.draftSheets = sheets;
    } else result.edits[item.id] = { ...item, sheets };
  }
  return result;
}

export function changedKeys(before: Map<string, DraftRecord>, after: Map<string, DraftRecord>) {
  const ids = new Set([...before.keys(), ...after.keys()]);
  return [...ids].filter((id) => {
    const a = before.get(id),
      b = after.get(id);
    return (
      !a ||
      !b ||
      a.sheets !== b.sheets ||
      a.folderId !== b.folderId ||
      a.name !== b.name ||
      a.version !== b.version
    );
  });
}

export async function openDrafts(namespace: string) {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('matrix-drafts:' + namespace, 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore('documents');
      request.result.createObjectStore('revisions');
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error('Хранилище занято'));
  });
  db.onversionchange = () => db.close();
  const stores = ['documents', 'revisions'];
  const revisions = new Map<string, number>();
  const items = await new Promise<DraftRecord[]>((resolve, reject) => {
    const tx = db.transaction(stores);
    const docs = tx.objectStore('documents').getAll();
    const versions = tx.objectStore('revisions').openCursor();
    versions.onsuccess = () => {
      const cursor = versions.result;
      if (cursor) {
        revisions.set(String(cursor.key), cursor.value);
        cursor.continue();
      }
    };
    tx.oncomplete = () => resolve(docs.result);
    tx.onabort = () => reject(tx.error);
  });

  // Чтение версии и запись документа выполняются в одной транзакции.
  function save(changes: Map<string, DraftRecord | undefined>) {
    return new Promise<void>((resolve, reject) => {
      const tx = db.transaction(stores, 'readwrite');
      const docs = tx.objectStore('documents'),
        versions = tx.objectStore('revisions');
      let conflict = false;
      for (const [key, item] of changes) {
        const get = versions.get(key);
        get.onsuccess = () => {
          const revision = get.result ?? 0;
          if (revision !== (revisions.get(key) ?? 0)) {
            conflict = true;
            tx.abort();
            return;
          }
          if (item) docs.put(item, key);
          else docs.delete(key);
          versions.put(revision + 1, key);
        };
      }
      tx.oncomplete = () => {
        for (const key of changes.keys()) revisions.set(key, (revisions.get(key) ?? 0) + 1);
        resolve();
      };
      tx.onabort = () =>
        reject(
          conflict
            ? new Error('Черновик изменён в другой вкладке. Экспортируйте правки перед обновлением.')
            : tx.error
        );
    });
  }
  return { items, save };
}

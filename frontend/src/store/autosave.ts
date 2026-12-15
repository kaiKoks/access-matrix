import { useMatrixStore } from './useMatrixStore';
import { changedKeys, openDrafts, records, recover } from './draftStorage';
import { API_BASE } from '@/services/http';

const unavailable = 'Автосохранение недоступно. Сохраните изменения на сервере или экспортируйте их.';

export async function startAutosave() {
  try {
    const storage = await openDrafts(API_BASE);
    const restored = recover(storage.items);
    const activeSystemId = restored.draftSheets.length
      ? 'DRAFT'
      : (Object.keys(restored.edits)[0] ?? 'ALL');
    useMatrixStore.setState({
      ...restored,
      activeSystemId,
      localStatus: storage.items.length ? 'Черновики восстановлены на этом устройстве' : '',
    });
    let last = records(restored);
    let timer: number | undefined;
    let saving = false;
    let queued = false;
    const flush = async () => {
      window.clearTimeout(timer);
      if (saving) {
        queued = true;
        return;
      }
      const current = records(useMatrixStore.getState());
      const ids = changedKeys(last, current);
      if (!ids.length) {
        if (!current.size) useMatrixStore.setState({ localStatus: '' });
        return;
      }
      saving = true;
      try {
        await storage.save(new Map(ids.map((id) => [id, current.get(id)])));
        last = current;
        if (!queued && !changedKeys(current, records(useMatrixStore.getState())).length)
          useMatrixStore.setState({
            localStatus: current.size ? 'Черновики сохранены на устройстве' : '',
          });
      } catch (error) {
        useMatrixStore.setState({
          localStatus:
            error instanceof Error && !(error instanceof DOMException) ? error.message : unavailable,
        });
      } finally {
        saving = false;
        if (queued) {
          queued = false;
          void flush();
        }
      }
    };
    useMatrixStore.subscribe((state, previous) => {
      if (
        state.edits === previous.edits &&
        state.draftSheets === previous.draftSheets &&
        state.draftName === previous.draftName &&
        state.draftFolderId === previous.draftFolderId
      )
        return;
      const removed =
        (previous.draftSheets.length && !state.draftSheets.length) ||
        Object.keys(previous.edits).some((id) => !state.edits[id]);
      window.clearTimeout(timer);
      if (removed) void flush();
      else {
        timer = window.setTimeout(flush, 350);
        useMatrixStore.setState({ localStatus: 'Сохранение на устройстве…' });
      }
    });
    window.addEventListener('pagehide', () => void flush());
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') void flush();
    });
  } catch {
    useMatrixStore.setState({ localStatus: unavailable });
  }
}

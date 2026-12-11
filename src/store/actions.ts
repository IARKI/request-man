import type { RequestItem } from "../lib/types";
import { useCollectionStore } from "./collectionStore";
import { newRequest, useRequestStore } from "./requestStore";


const tabOf = (id: string) => useRequestStore.getState().tabs.find((t) => t.id === id);

/** Save an open request. Opens the Save dialog when it has never been saved (and no target is given). */
export function requestSave(tabId: string, target?: { name: string; folderId?: string; newCollection?: string }): boolean {
  const tab = tabOf(tabId);
  if (!tab) return false;
  const cols = useCollectionStore.getState();
  const saved = tab.snapshot !== null;

  if (saved) {
    cols.updateRequest(tab.draft);
    useRequestStore.getState().markSaved(tabId, tab.draft);
    return true;
  }
  if (!target) {
    useRequestStore.setState({ saveDialogFor: tabId });
    return false;
  }
  const folderId = target.folderId ?? cols.addFolder(null, target.newCollection?.trim() || "New collection");
  const req: RequestItem = { ...tab.draft, name: target.name.trim() || "Untitled request" };
  useCollectionStore.getState().addRequest(folderId, req);
  useRequestStore.getState().markSaved(tabId, req);
  useRequestStore.setState({ saveDialogFor: null });
  return true;
}

export function renameNode(id: string, name: string) {
  const trimmed = name.trim();
  if (!trimmed) return;
  useCollectionStore.getState().rename(id, trimmed);
  useRequestStore.getState().syncName(id, trimmed);
}

/** Delete a folder or request; tabs showing removed requests are closed. */
export function deleteNode(id: string) {
  const removed = useCollectionStore.getState().remove(id);
  useRequestStore.getState().closeTabs(removed);
}

export function duplicateRequest(id: string) {
  const copy = useCollectionStore.getState().duplicate(id);
  if (copy) useRequestStore.getState().openRequest(copy);
}

/** Create a saved, empty request inside a folder and open it. */
export function createRequestIn(folderId: string) {
  const req = { ...newRequest(), name: "New request" };
  useCollectionStore.getState().addRequest(folderId, req);
  useRequestStore.getState().openRequest(req);
}

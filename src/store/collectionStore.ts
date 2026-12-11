import { create } from "zustand";
import { normalizeFolders } from "../lib/normalize";
import { loadData } from "../lib/ipc";
import { reportLoadError, scheduleSave } from "../lib/persist";
import { addFolder, addRequest, copyOf, findRequest, moveNode, newFolder, removeNode, renameNode, updateRequest } from "../lib/tree";
import type { Folder, RequestItem, Variable } from "../lib/types";

interface State {
  collections: Folder[];
  loaded: boolean;
  loadError: string | null;
  load: () => Promise<void>;
  /** Create a folder (top-level when parentId is null) and return its id. */
  addFolder: (parentId: string | null, name: string) => string;
  addRequest: (folderId: string, req: RequestItem, afterId?: string) => void;
  updateRequest: (req: RequestItem) => void;
  rename: (id: string, name: string) => void;
  /** Add an imported collection at the top level. */
  importCollection: (folder: Folder) => void;
  setVariables: (folderId: string, variables: Variable[]) => void;
  move: (id: string, parentId: string | null, beforeId?: string) => void;
  /** Returns the ids of every request that was removed. */
  remove: (id: string) => string[];
  /** Returns the copy, or null when the original is not in a collection. */
  duplicate: (id: string) => RequestItem | null;
}

export const useCollectionStore = create<State>((set, get) => ({
  collections: [],
  loaded: false,
  loadError: null,

  async load() {
    try {
      const d = await loadData<{ collections?: Folder[] }>("collections");
      set({ collections: normalizeFolders(d?.collections ?? []), loaded: true, loadError: null });
    } catch (e) {
      // Leave `loaded` false so a read error can never overwrite the file with an empty list.
      reportLoadError("collections", e);
      set({ loadError: `Could not read collections: ${String(e)}` });
    }
  },

  importCollection: (folder) => set((s) => ({ collections: [...s.collections, folder] })),
  setVariables: (folderId, variables) =>
    set((s) => ({ collections: s.collections.map((f) => (f.id === folderId ? { ...f, variables } : f)) })),

  addFolder(parentId, name) {
    const f = newFolder(name);
    set((s) => ({ collections: addFolder(s.collections, parentId, f) }));
    return f.id;
  },
  addRequest: (folderId, req, afterId) => set((s) => ({ collections: addRequest(s.collections, folderId, req, afterId) })),
  updateRequest: (req) => set((s) => ({ collections: updateRequest(s.collections, req) })),
  rename: (id, name) => set((s) => ({ collections: renameNode(s.collections, id, name) })),
  move: (id, parentId, beforeId) => set((s) => ({ collections: moveNode(s.collections, id, parentId, beforeId) })),

  remove(id) {
    const { collections, removed } = removeNode(get().collections, id);
    set({ collections });
    return removed;
  },

  duplicate(id) {
    const found = findRequest(get().collections, id);
    if (!found) return null;
    const copy = copyOf(found.request);
    get().addRequest(found.path[found.path.length - 1].id, copy, id);
    return copy;
  },
}));

useCollectionStore.subscribe((s, prev) => {
  if (!s.loaded || s.collections === prev.collections) return;
  scheduleSave("collections", 300, () => ({ collections: s.collections }));
});

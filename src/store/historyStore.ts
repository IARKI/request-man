import { create } from "zustand";
import { normalizeRequest } from "../lib/normalize";
import { loadData } from "../lib/ipc";
import { reportLoadError, scheduleSave } from "../lib/persist";
import type { HistoryEntry } from "../lib/types";

/** Oldest entries are dropped beyond this many. */
export const HISTORY_LIMIT = 100;

interface State {
  entries: HistoryEntry[];
  loaded: boolean;
  loadError: string | null;
  load: () => Promise<void>;
  add: (entry: Omit<HistoryEntry, "id" | "at">) => void;
  remove: (id: string) => void;
  clear: () => void;
}

export const useHistoryStore = create<State>((set) => ({
  entries: [],
  loaded: false,
  loadError: null,

  async load() {
    try {
      const d = await loadData<{ entries?: HistoryEntry[] }>("history");
      set({ entries: (d?.entries ?? []).map((e) => ({ ...e, request: normalizeRequest(e.request) })), loaded: true, loadError: null });
    } catch (e) {
      reportLoadError("history", e);
      set({ loadError: `Could not read history: ${String(e)}` });
    }
  },

  add: (entry) =>
    set((s) => ({ entries: [{ ...entry, id: crypto.randomUUID(), at: Date.now() }, ...s.entries].slice(0, HISTORY_LIMIT) })),
  remove: (id) => set((s) => ({ entries: s.entries.filter((e) => e.id !== id) })),
  clear: () => set({ entries: [] }),
}));

useHistoryStore.subscribe((s, prev) => {
  if (!s.loaded || s.entries === prev.entries) return;
  scheduleSave("history", 500, () => ({ entries: s.entries }));
});

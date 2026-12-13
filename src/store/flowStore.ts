import { create } from "zustand";
import { cloneFlow, newFlow, normalizeFlow } from "../lib/flowModel";
import type { Flow } from "../lib/flowTypes";
import { loadData } from "../lib/ipc";
import { reportLoadError, scheduleSave } from "../lib/persist";

interface State {
  flows: Flow[];
  loaded: boolean;
  loadError: string | null;
  load: () => Promise<void>;
  /** Create an empty flow and return its id. */
  add: (name?: string) => string;
  /** Replace a flow with an edited copy. */
  update: (flow: Flow) => void;
  rename: (id: string, name: string) => void;
  duplicate: (id: string) => string | null;
  remove: (id: string) => void;
  /** Add flows read from an import after the existing ones. */
  importFlows: (flows: Flow[]) => void;
  /** Add flows exactly as given, keeping their ids (they already point at each other). */
  addMany: (flows: Flow[]) => void;
}

export const useFlowStore = create<State>((set, get) => ({
  flows: [],
  loaded: false,
  loadError: null,

  async load() {
    try {
      const d = await loadData<{ flows?: Flow[] }>("flows");
      set({ flows: (d?.flows ?? []).map(normalizeFlow), loaded: true, loadError: null });
    } catch (e) {
      reportLoadError("flows", e);
      set({ loadError: `Could not read flows: ${String(e)}` });
    }
  },

  add(name = "New flow") {
    const f = newFlow(name);
    set((s) => ({ flows: [...s.flows, f] }));
    return f.id;
  },
  update: (flow) => set((s) => ({ flows: s.flows.map((f) => (f.id === flow.id ? flow : f)) })),
  rename: (id, name) => set((s) => ({ flows: s.flows.map((f) => (f.id === id ? { ...f, name } : f)) })),
  duplicate(id) {
    const src = get().flows.find((f) => f.id === id);
    if (!src) return null;
    const copy = cloneFlow(src);
    set((s) => ({ flows: [...s.flows, copy] }));
    return copy.id;
  },
  remove: (id) => set((s) => ({ flows: s.flows.filter((f) => f.id !== id) })),
  addMany: (flows) => set((s) => ({ flows: [...s.flows, ...flows.map(normalizeFlow)] })),
  importFlows: (flows) => set((s) => ({ flows: [...s.flows, ...flows.map((f) => ({ ...normalizeFlow(f), id: crypto.randomUUID() }))] })),
}));

// Save only after a successful load, so a read error can never overwrite the file with an empty list.
useFlowStore.subscribe((s, prev) => {
  if (!s.loaded || s.flows === prev.flows) return;
  scheduleSave("flows", 400, () => ({ flows: s.flows }));
});

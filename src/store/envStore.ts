import { create } from "zustand";
import { loadData, } from "../lib/ipc";
import { reportLoadError, scheduleSave } from "../lib/persist";
import { moveItem, removeCollection, removeEnvironments, setCollectionMode } from "../lib/envOps";
import { pruneSelection, toggleEnvironment } from "../lib/resolve";
import { buildTemplate, envColor, type TemplateKey } from "../lib/templates";
import type { Combo, EnvCollection, EnvStore, Environment, Variable } from "../lib/types";

interface State extends EnvStore {
  /** Saving is enabled only after a successful load, so a read error can never overwrite data. */
  loaded: boolean;
  loadError: string | null;
  load: () => Promise<void>;
  toggle: (envId: string) => void;
  clear: () => void;
  applyCombo: (id: string) => void;
  saveCombo: (name: string) => void;
  addCollection: (name: string, mode: EnvCollection["mode"]) => void;
  addTemplate: (key: TemplateKey) => void;
  renameCollection: (id: string, name: string) => void;
  setMode: (id: string, mode: EnvCollection["mode"]) => void;
  moveCollection: (id: string, delta: -1 | 1) => void;
  deleteCollection: (id: string) => void;
  addEnvironment: (collectionId: string) => string;
  /** A copy of an environment, placed right after it and named "<name> Copy". Returns the new id. */
  duplicateEnvironment: (envId: string) => string | null;
  updateEnvironment: (envId: string, patch: Partial<Pick<Environment, "name" | "color">>) => void;
  setVariables: (envId: string, variables: Variable[]) => void;
  moveEnvironment: (envId: string, delta: -1 | 1) => void;
  deleteEnvironment: (envId: string) => void;
  renameCombo: (id: string, name: string) => void;
  deleteCombo: (id: string) => void;
  /** Add imported collections (and combos) after the existing ones. */
  importEnvironments: (collections: EnvCollection[], combos: Combo[]) => void;
}

const snapshot = (s: EnvStore): EnvStore => ({ collections: s.collections, combos: s.combos, selected: s.selected });

const mapEnv = (cols: EnvCollection[], envId: string, fn: (e: Environment) => Environment) =>
  cols.map((c) => ({ ...c, environments: c.environments.map((e) => (e.id === envId ? fn(e) : e)) }));

const envCount = (cols: EnvCollection[]) => cols.reduce((n, c) => n + c.environments.length, 0);

export const useEnvStore = create<State>((set, get) => ({
  collections: [],
  combos: [],
  selected: [],
  loaded: false,
  loadError: null,

  async load() {
    try {
      const d = await loadData<Partial<EnvStore>>("environments");
      const collections = d?.collections ?? [];
      set({
        collections,
        combos: d?.combos ?? [],
        selected: pruneSelection(collections, d?.selected ?? []),
        loaded: true,
        loadError: null,
      });
    } catch (e) {
      reportLoadError("environments", e);
      set({ loadError: `Could not read environments: ${String(e)}` });
    }
  },

  toggle: (envId) => set((s) => ({ selected: toggleEnvironment(s.collections, s.selected, envId) })),
  clear: () => set({ selected: [] }),

  applyCombo(id) {
    const combo = get().combos.find((c) => c.id === id);
    if (combo) set((s) => ({ selected: pruneSelection(s.collections, combo.envIds) }));
  },

  saveCombo(name) {
    const { selected, combos } = get();
    const combo: Combo = { id: crypto.randomUUID(), name: name.trim(), envIds: selected };
    if (combo.name && selected.length) set({ combos: [...combos, combo] });
  },

  addCollection: (name, mode) =>
    set((s) => ({ collections: [...s.collections, { id: crypto.randomUUID(), name: name.trim(), mode, environments: [] }] })),

  addTemplate: (key) => set((s) => ({ collections: [...s.collections, buildTemplate(key, envCount(s.collections))] })),

  renameCollection: (id, name) => set((s) => ({ collections: s.collections.map((c) => (c.id === id ? { ...c, name } : c)) })),
  setMode: (id, mode) => set((s) => setCollectionMode(snapshot(s), id, mode)),
  moveCollection: (id, delta) =>
    set((s) => ({ collections: moveItem(s.collections, s.collections.findIndex((c) => c.id === id), delta) })),
  deleteCollection: (id) => set((s) => removeCollection(snapshot(s), id)),

  addEnvironment(collectionId) {
    const id = crypto.randomUUID();
    set((s) => ({
      collections: s.collections.map((c) =>
        c.id === collectionId
          ? { ...c, environments: [...c.environments, { id, name: "New environment", color: envColor(envCount(s.collections)), variables: [] }] }
          : c,
      ),
    }));
    return id;
  },
  duplicateEnvironment(envId) {
    const id = crypto.randomUUID();
    let made = false;
    set((s) => ({
      collections: s.collections.map((c) => {
        const i = c.environments.findIndex((e) => e.id === envId);
        if (i < 0) return c;
        made = true;
        const src = c.environments[i];
        const copy = { ...structuredClone(src), id, name: `${src.name} Copy` };
        return { ...c, environments: [...c.environments.slice(0, i + 1), copy, ...c.environments.slice(i + 1)] };
      }),
    }));
    return made ? id : null;
  },
  updateEnvironment: (envId, patch) => set((s) => ({ collections: mapEnv(s.collections, envId, (e) => ({ ...e, ...patch })) })),
  setVariables: (envId, variables) => set((s) => ({ collections: mapEnv(s.collections, envId, (e) => ({ ...e, variables })) })),
  moveEnvironment: (envId, delta) =>
    set((s) => ({
      collections: s.collections.map((c) => {
        const i = c.environments.findIndex((e) => e.id === envId);
        return i < 0 ? c : { ...c, environments: moveItem(c.environments, i, delta) };
      }),
    })),
  deleteEnvironment: (envId) => set((s) => removeEnvironments(snapshot(s), [envId])),

  renameCombo: (id, name) => set((s) => ({ combos: s.combos.map((c) => (c.id === id ? { ...c, name } : c)) })),
  deleteCombo: (id) => set((s) => ({ combos: s.combos.filter((c) => c.id !== id) })),
  importEnvironments: (collections, combos) => set((s) => ({ collections: [...s.collections, ...collections], combos: [...s.combos, ...combos] })),
}));

useEnvStore.subscribe((s, prev) => {
  if (!s.loaded) return;
  if (s.collections === prev.collections && s.combos === prev.combos && s.selected === prev.selected) return;
  scheduleSave("environments", 300, () => ({ collections: s.collections, combos: s.combos, selected: s.selected }));
});

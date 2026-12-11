import type { Combo, EnvCollection, EnvStore } from "./types";

/** Move an item one step up (-1) or down (+1). Returns the same array when it cannot move. */
export function moveItem<T>(arr: T[], index: number, delta: -1 | 1): T[] {
  const to = index + delta;
  if (index < 0 || index >= arr.length || to < 0 || to >= arr.length) return arr;
  const next = arr.slice();
  [next[index], next[to]] = [next[to], next[index]];
  return next;
}

/** What deleting these environments would touch, for the confirmation dialog. */
export function impactOfDeleting(state: EnvStore, envIds: string[]) {
  const ids = new Set(envIds);
  const all = state.collections.flatMap((c) => c.environments);
  return {
    activeNames: all.filter((e) => ids.has(e.id) && state.selected.includes(e.id)).map((e) => e.name),
    comboNames: state.combos.filter((c) => c.envIds.some((id) => ids.has(id))).map((c) => c.name),
  };
}

/** Delete environments everywhere: selection loses them, combos lose them, empty combos are dropped. */
export function removeEnvironments(state: EnvStore, envIds: string[]): EnvStore {
  const ids = new Set(envIds);
  const combos: Combo[] = state.combos
    .map((c) => ({ ...c, envIds: c.envIds.filter((id) => !ids.has(id)) }))
    .filter((c) => c.envIds.length > 0);
  return {
    collections: state.collections.map((c) => ({ ...c, environments: c.environments.filter((e) => !ids.has(e.id)) })),
    combos,
    selected: state.selected.filter((id) => !ids.has(id)),
  };
}

/** Deleting a collection deletes all of its environments. */
export function removeCollection(state: EnvStore, collectionId: string): EnvStore {
  const doomed = state.collections.find((c) => c.id === collectionId);
  if (!doomed) return state;
  const next = removeEnvironments(state, doomed.environments.map((e) => e.id));
  return { ...next, collections: next.collections.filter((c) => c.id !== collectionId) };
}

/** Switching to "pick one" keeps only the highest-priority active environment of that collection. */
export function setCollectionMode(state: EnvStore, collectionId: string, mode: EnvCollection["mode"]): EnvStore {
  const col = state.collections.find((c) => c.id === collectionId);
  if (!col) return state;
  let selected = state.selected;
  if (mode === "one") {
    const active = col.environments.filter((e) => selected.includes(e.id));
    const keep = active[active.length - 1]?.id;
    const own = new Set(col.environments.map((e) => e.id));
    selected = selected.filter((id) => !own.has(id) || id === keep);
  }
  return { ...state, collections: state.collections.map((c) => (c.id === collectionId ? { ...c, mode } : c)), selected };
}

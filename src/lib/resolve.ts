import { dynamicValue } from "./dynamic";
import type { EnvCollection, Variable } from "./types";

export interface ResolvedVar {
  key: string;
  value: string;
  secret: boolean;
  from: { collection: string; environment: string; color: string };
  /** Names of lower-priority environments this value overrides. */
  overrides: string[];
}

/** Flatten collections to environments in priority order (lowest priority first). */
function ordered(collections: EnvCollection[]) {
  return collections.flatMap((c) => c.environments.map((e) => ({ c, e })));
}

/** Variables that belong to the request collection a request lives in. */
export interface CollectionVars {
  name: string;
  variables: Variable[];
}

/**
 * Merge variables; the last definition of a key wins. Collection variables come first, so any
 * selected environment overrides them, and environments override each other in collection order.
 */
export function resolveVariables(collections: EnvCollection[], selected: string[], collectionVars?: CollectionVars | null, scriptVars?: Record<string, string>): ResolvedVar[] {
  const active = new Set(selected);
  const byKey = new Map<string, ResolvedVar>();
  for (const v of collectionVars?.variables ?? []) {
    if (!v.key.trim()) continue;
    byKey.set(v.key, {
      key: v.key,
      value: v.value,
      secret: v.secret,
      from: { collection: collectionVars!.name, environment: "Collection variables", color: "#9aa1ac" },
      overrides: [],
    });
  }
  for (const { c, e } of ordered(collections)) {
    if (!active.has(e.id)) continue;
    for (const v of e.variables) {
      if (!v.key.trim()) continue;
      const prev = byKey.get(v.key);
      byKey.set(v.key, {
        key: v.key,
        value: v.value,
        secret: v.secret,
        from: { collection: c.name, environment: e.name, color: e.color },
        overrides: prev ? [...prev.overrides, prev.from.environment] : [],
      });
    }
  }
  // Variables set by scripts apply to this session and beat everything else.
  for (const [key, value] of Object.entries(scriptVars ?? {})) {
    const prev = byKey.get(key);
    byKey.set(key, {
      key,
      value,
      secret: prev?.secret ?? false,
      from: { collection: "", environment: "Script variables", color: "#a78bfa" },
      overrides: prev ? [...prev.overrides, prev.from.environment] : [],
    });
  }
  return [...byKey.values()];
}

/** Replace {{name}} with resolved values; unknown names stay as typed and are reported. */
export function interpolate(text: string, vars: ResolvedVar[]): { text: string; missing: string[] } {
  const map = new Map(vars.map((v) => [v.key, v.value]));
  const missing = new Set<string>();
  const out = text.replace(/\{\{\s*(\$?[\w.-]+)\s*\}\}/g, (whole, name: string) => {
    if (map.has(name)) return map.get(name)!;
    const dynamic = dynamicValue(name);
    if (dynamic !== undefined) return dynamic;
    missing.add(name);
    return whole;
  });
  return { text: out, missing: [...missing] };
}

/** Toggle an environment, enforcing "pick one" collections. Never forces a selection. */
export function toggleEnvironment(collections: EnvCollection[], selected: string[], envId: string): string[] {
  if (selected.includes(envId)) return selected.filter((id) => id !== envId);
  const owner = collections.find((c) => c.environments.some((e) => e.id === envId));
  if (!owner) return selected;
  const siblings = new Set(owner.environments.map((e) => e.id));
  const base = owner.mode === "one" ? selected.filter((id) => !siblings.has(id)) : selected;
  return [...base, envId];
}

/** Drop ids that no longer exist (e.g. after deleting a collection). */
export function pruneSelection(collections: EnvCollection[], ids: string[]): string[] {
  const known = new Set(collections.flatMap((c) => c.environments.map((e) => e.id)));
  return ids.filter((id) => known.has(id));
}

/** Variable names used in a piece of text, in order of first appearance. */
export function extractVariables(text: string): string[] {
  const names = new Set<string>();
  for (const m of text.matchAll(/\{\{\s*(\$?[\w.-]+)\s*\}\}/g)) names.add(m[1]);
  return [...names];
}

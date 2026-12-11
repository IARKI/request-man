import { resolveVariables } from "./resolve";
import type { Combo, EnvCollection, Environment, Variable } from "./types";

type PM = Record<string, unknown>;
const arr = (v: unknown): PM[] => (Array.isArray(v) ? (v as PM[]) : []);
const str = (v: unknown): string => (typeof v === "string" ? v : "");

export const REQUESTMAN_ENV_SCHEMA = "https://requestman.app/schema/environments/v1.json";

/** What to export. */
export type EnvScope =
  | { kind: "all" }
  | { kind: "collection"; id: string }
  | { kind: "environment"; id: string }
  | { kind: "combo"; id: string }
  | { kind: "selection" };

export interface EnvSource {
  collections: EnvCollection[];
  combos: Combo[];
  selected: string[];
}

export interface Resolved {
  /** Shown in the dialog title and used for file names. */
  title: string;
  /** Environments in collection (priority) order. */
  envIds: string[];
  /** Name for a merged Postman environment. */
  mergedName: string;
}

export function resolveScope(src: EnvSource, scope: EnvScope): Resolved {
  const all = src.collections.flatMap((c) => c.environments);
  const ordered = (ids: string[]) => src.collections.flatMap((c) => c.environments).filter((e) => ids.includes(e.id)).map((e) => e.id);
  switch (scope.kind) {
    case "all":
      return { title: "all environments", envIds: all.map((e) => e.id), mergedName: "All environments" };
    case "collection": {
      const c = src.collections.find((x) => x.id === scope.id);
      return { title: `the “${c?.name ?? ""}” collection`, envIds: (c?.environments ?? []).map((e) => e.id), mergedName: c?.name ?? "Environment" };
    }
    case "environment": {
      const e = all.find((x) => x.id === scope.id);
      return { title: `“${e?.name ?? ""}”`, envIds: e ? [e.id] : [], mergedName: e?.name ?? "Environment" };
    }
    case "combo": {
      const c = src.combos.find((x) => x.id === scope.id);
      return { title: `the combo “${c?.name ?? ""}”`, envIds: ordered(c?.envIds ?? []), mergedName: c?.name ?? "Combo" };
    }
    case "selection":
      return { title: "the selected environments", envIds: ordered(src.selected), mergedName: ordered(src.selected).map((id) => all.find((e) => e.id === id)?.name).join(" + ") || "Selection" };
  }
}

const value = (v: Variable, includeSecrets: boolean) => (v.secret && !includeSecrets ? "" : v.value);

export function hasSecrets(src: EnvSource, envIds: string[]): boolean {
  return src.collections.flatMap((c) => c.environments).some((e) => envIds.includes(e.id) && e.variables.some((v) => v.secret && v.key.trim()));
}

/** Postman's environment file: name plus a list of values with type "default" or "secret". */
export function toPostmanEnv(name: string, vars: Variable[], includeSecrets: boolean): PM {
  return {
    id: crypto.randomUUID(),
    name,
    values: vars.filter((v) => v.key.trim()).map((v) => ({ key: v.key, value: value(v, includeSecrets), type: v.secret ? "secret" : "default", enabled: true })),
    _postman_variable_scope: "environment",
    _postman_exported_at: new Date().toISOString(),
    _postman_exported_using: "RequestMan",
  };
}

export interface ExportFile {
  name: string;
  json: PM;
}

/**
 * Postman has no collections of environments and no combinations, so for Postman either each
 * environment becomes its own file, or (merged) the chosen environments are combined into one
 * environment: variables are merged in priority order, later collections overriding earlier ones.
 */
export function postmanFiles(src: EnvSource, r: Resolved, merge: boolean, includeSecrets: boolean): ExportFile[] {
  if (merge) {
    const vars = resolveVariables(src.collections, r.envIds).map((v) => ({ key: v.key, value: v.value, secret: v.secret }));
    return [{ name: r.mergedName, json: toPostmanEnv(r.mergedName, vars, includeSecrets) }];
  }
  const envs = src.collections.flatMap((c) => c.environments).filter((e) => r.envIds.includes(e.id));
  return envs.map((e) => ({ name: e.name, json: toPostmanEnv(e.name, e.variables, includeSecrets) }));
}

/** RequestMan's own format keeps the structure: collections, their modes and order, colours and combos. */
export function requestManFile(src: EnvSource, r: Resolved, includeSecrets: boolean, withCombos: boolean): ExportFile {
  const ids = new Set(r.envIds);
  const collections = src.collections
    .map((c) => ({ c, envs: c.environments.filter((e) => ids.has(e.id)) }))
    .filter((x) => x.envs.length > 0)
    .map(({ c, envs }) => ({
      name: c.name,
      mode: c.mode,
      environments: envs.map((e) => ({ name: e.name, color: e.color, variables: e.variables.filter((v) => v.key.trim()).map((v) => ({ key: v.key, value: value(v, includeSecrets), type: v.secret ? "secret" : "default" })) })),
    }));
  const path = (id: string) => {
    for (const c of src.collections) {
      const e = c.environments.find((x) => x.id === id);
      if (e) return { collection: c.name, environment: e.name };
    }
    return null;
  };
  const combos = withCombos
    ? src.combos
        .filter((c) => c.envIds.every((id) => ids.has(id)))
        .map((c) => ({ name: c.name, environments: c.envIds.map(path).filter((p) => p !== null) }))
    : [];
  return { name: r.mergedName, json: { info: { name: r.mergedName, schema: REQUESTMAN_ENV_SCHEMA, version: 1 }, collections, combos } };
}

/* ---------------------------------- import --------------------------------- */

export interface ImportedEnvs {
  collections: EnvCollection[];
  combos: Combo[];
}

const COLORS = ["#94a3b8", "#fbbf24", "#f87171", "#38bdf8", "#f472b6", "#5eead4", "#a78bfa", "#4ade80"];

export const isPostmanEnv = (j: unknown): boolean => (j as PM)?._postman_variable_scope === "environment" || (Array.isArray((j as PM)?.values) && typeof (j as PM)?.name === "string" && !("item" in (j as PM)));
export const isRequestManEnvs = (j: unknown): boolean => str(((j as PM)?.info as PM | undefined)?.schema).includes("requestman.app/schema/environments");

export function fromPostmanEnv(json: unknown): ImportedEnvs {
  const j = json as PM;
  const env: Environment = {
    id: crypto.randomUUID(),
    name: str(j.name) || "Imported environment",
    color: COLORS[0],
    variables: arr(j.values).filter((v) => str(v.key)).map((v) => ({ key: str(v.key), value: str(v.value), secret: v.type === "secret" })),
  };
  return { collections: [{ id: crypto.randomUUID(), name: "Imported", mode: "many", environments: [env] }], combos: [] };
}

export function fromRequestManEnvs(json: unknown): ImportedEnvs {
  if (!isRequestManEnvs(json)) throw new Error("This is not a RequestMan environments file.");
  const j = json as PM;
  let n = 0;
  const collections: EnvCollection[] = arr(j.collections).map((c) => ({
    id: crypto.randomUUID(),
    name: str(c.name) || "Imported",
    mode: c.mode === "one" ? "one" : "many",
    environments: arr(c.environments).map((e) => ({
      id: crypto.randomUUID(),
      name: str(e.name) || "Environment",
      color: str(e.color) || COLORS[n++ % COLORS.length],
      variables: arr(e.variables).filter((v) => str(v.key)).map((v) => ({ key: str(v.key), value: str(v.value), secret: v.type === "secret" })),
    })),
  }));
  const find = (p: PM) => collections.find((c) => c.name === str(p.collection))?.environments.find((e) => e.name === str(p.environment))?.id;
  const combos: Combo[] = arr(j.combos)
    .map((c) => ({ id: crypto.randomUUID(), name: str(c.name) || "Combo", envIds: arr(c.environments).map(find).filter((x): x is string => !!x) }))
    .filter((c) => c.envIds.length > 0);
  return { collections, combos };
}

import type { BuiltRequest } from "./buildRequest";
import type { ScriptInput, ScriptRequest, ScriptResponse } from "./scriptRuntime";
import type { EnvCollection, Environment, HttpResponse, KeyValue, Method, RequestItem, Variable } from "./types";
import type { ResolvedVar } from "./resolve";

const METHODS: Method[] = ["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"];

/** The environment scripts write to: the selected one with the highest priority. */
export function writableEnv(collections: EnvCollection[], selected: string[]): Environment | null {
  const active = collections.flatMap((c) => c.environments).filter((e) => selected.includes(e.id));
  return active.length ? active[active.length - 1] : null;
}

/**
 * Where a flow writes variable `key`: the highest-priority selected environment that already has it,
 * otherwise the highest-priority selected environment.
 */
export function envForVariable(collections: EnvCollection[], selected: string[], key: string): Environment | null {
  const active = collections.flatMap((c) => c.environments).filter((e) => selected.includes(e.id));
  const has = active.filter((e) => e.variables.some((v) => v.key === key));
  return has.length ? has[has.length - 1] : writableEnv(collections, selected);
}

export const varsToMap = (vars: Variable[]): Record<string, string> => Object.fromEntries(vars.filter((v) => v.key.trim()).map((v) => [v.key, v.value]));

/** Apply a script's edits to an environment's variables: values change in place (keeping secret flags), new keys are appended, removed keys dropped. */
export function applyEnvChanges(vars: Variable[], next: Record<string, string>): Variable[] {
  const kept = vars.filter((v) => !v.key.trim() || Object.prototype.hasOwnProperty.call(next, v.key)).map((v) => (v.key.trim() ? { ...v, value: next[v.key] } : v));
  const known = new Set(vars.map((v) => v.key));
  const added = Object.entries(next).filter(([k]) => !known.has(k)).map(([key, value]) => ({ key, value, secret: false }));
  return [...kept, ...added];
}

export const resolvedToMap = (vars: ResolvedVar[]): Record<string, string> => Object.fromEntries(vars.map((v) => [v.key, v.value]));

export function draftToScriptRequest(d: RequestItem): ScriptRequest {
  const raw = d.body.type === "json" || d.body.type === "text" || d.body.type === "xml";
  return {
    method: d.method,
    url: d.url,
    headers: d.headers.filter((h) => h.enabled && h.key.trim()).map((h) => ({ key: h.key, value: h.value })),
    body: raw ? d.body.content : "",
  };
}

export function builtToScriptRequest(b: BuiltRequest): ScriptRequest {
  return { method: b.method, url: b.url, headers: b.headers, body: b.body ?? "" };
}

export function responseToScript(r: HttpResponse): ScriptResponse {
  return { status: r.status, statusText: r.statusText, headers: r.headers, body: r.body, timeMs: r.timeMs, sizeBytes: r.sizeBytes };
}

/** Copy what a pre-request script changed onto a copy of the draft. The saved request is never touched. */
export function applyRequestChanges(draft: RequestItem, out: ScriptRequest): RequestItem {
  const method = String(out.method).toUpperCase() as Method;
  if (!METHODS.includes(method)) throw new Error(`rm.request.method must be one of ${METHODS.join(", ")}, not "${out.method}".`);
  const next: RequestItem = structuredClone(draft);
  next.method = method;
  next.url = String(out.url);
  const disabled = next.headers.filter((h) => !(h.enabled && h.key.trim()));
  const before = next.headers.filter((h) => h.enabled && h.key.trim());
  const rows: KeyValue[] = out.headers.map((h, i) => {
    const same = before.find((b) => b.key.toLowerCase() === h.key.toLowerCase());
    return { id: same?.id ?? `script-${i}`, key: h.key, value: h.value, enabled: true };
  });
  next.headers = [...rows, ...disabled];
  if (next.body.type === "json" || next.body.type === "text" || next.body.type === "xml") next.body = { ...next.body, content: String(out.body) };
  return next;
}

export const hasScript = (s: string | undefined): s is string => !!s && s.trim() !== "";

export function scriptInput(phase: "pre" | "post", request: ScriptRequest, response: ScriptResponse | undefined, scriptVars: Record<string, string>, resolved: ResolvedVar[], env: Environment | null): ScriptInput {
  return { phase, request, response, variables: scriptVars, resolved: resolvedToMap(resolved), env: env ? { name: env.name, variables: varsToMap(env.variables) } : null };
}

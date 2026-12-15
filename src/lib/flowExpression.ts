import type { QuickJSWASMModule } from "quickjs-emscripten-core";
import type { StepData } from "./flowTypes";
import { runScript } from "./scriptRuntime";

/** What `rm.flow.steps.<key>` looks like inside an expression. */
export function stepForScript(s: StepData) {
  return {
    status: s.status,
    statusText: s.statusText,
    ok: s.ok,
    timeMs: s.timeMs,
    size: s.size,
    body: s.body,
    json: s.json ?? null,
    headers: Object.fromEntries(s.headers.map(([k, v]) => [k.toLowerCase(), v])),
  };
}

/**
 * Evaluate a decision's JavaScript expression in the same sandbox as scripts. The expression can read
 * rm.flow.steps, rm.flow.prev, rm.variables and rm.env, and its truthiness is the answer.
 */
export function evalFlowExpression(
  qjs: QuickJSWASMModule,
  code: string,
  steps: Record<string, StepData>,
  prev: string | null,
  resolved: Record<string, string>,
  /** The environment `rm.env` reads: the highest-priority selected one. */
  env: { name: string; variables: Record<string, string> } | null = null,
): boolean {
  const out = runScript(qjs, `rm.variables.set("__result", String(!!(function () { return (${code}\n); })()));`, {
    phase: "post",
    request: { method: "", url: "", headers: [], body: "" },
    variables: {},
    resolved,
    env,
    flow: { steps: Object.fromEntries(Object.entries(steps).map(([k, v]) => [k, stepForScript(v)])), prev },
  });
  if (out.error) throw new Error(out.error);
  return out.variables["__result"] === "true";
}

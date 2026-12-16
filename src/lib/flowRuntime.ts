import { buildRequest, validateUrl } from "./buildRequest";
import { evalFlowExpression } from "./flowExpression";
import { runFlow, type ExecResult, type FlowDeps, type RunOptions } from "./flowRunner";
import type { Flow, FlowRunResult } from "./flowTypes";
import { cancelRequest, sendRequest } from "./ipc";
import { resolveVariables, type ResolvedVar } from "./resolve";
import { applyEnvChanges, applyRequestChanges, builtToScriptRequest, envForVariable, draftToScriptRequest, hasScript, resolvedToMap, responseToScript, scriptInput, varsToMap, writableEnv } from "./scriptApply";
import { engine, execute } from "./scriptEngine";
import { findRequest, rootOf } from "./tree";
import type { RequestItem } from "./types";
import { useCollectionStore } from "../store/collectionStore";
import { useEnvStore } from "../store/envStore";
import { useFlowStore } from "../store/flowStore";
import { useHistoryStore } from "../store/historyStore";
import { useScriptVars } from "../store/scriptVarStore";
import { useSettingsStore } from "../store/settingsStore";

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** Variables in effect for some environments: collection variables of the request, environments, then script variables. */
function varsFor(envIds: string[], requestId?: string): ResolvedVar[] {
  const { collections } = useEnvStore.getState();
  const root = requestId ? rootOf(useCollectionStore.getState().collections, requestId) : null;
  return resolveVariables(collections, envIds, root ? { name: root.name, variables: root.variables ?? [] } : null, useScriptVars.getState().vars);
}

/** Send one request the way the Send button does (scripts included), but without a tab. */
async function executeRequest(req: RequestItem, opts: { envIds: string[]; extraVars: ResolvedVar[]; signal?: AbortSignal }): Promise<ExecResult> {
  const fail = (error: string, method: string = req.method, url: string = req.url): ExecResult => ({ error, method, url });
  const requestId = crypto.randomUUID();
  const onAbort = () => void cancelRequest(requestId);
  opts.signal?.addEventListener("abort", onAbort);
  try {
    const { collections } = useEnvStore.getState();
    const env = writableEnv(collections, opts.envIds);
    const run = async (phase: "pre" | "post", code: string, scriptReq: ReturnType<typeof draftToScriptRequest>, response?: Parameters<typeof responseToScript>[0]) => {
      const out = await execute(code, scriptInput(phase, scriptReq, response && responseToScript(response), useScriptVars.getState().vars, varsFor(opts.envIds, req.id), env));
      useScriptVars.getState().replace(out.variables);
      if (env && out.env) useEnvStore.getState().setVariables(env.id, applyEnvChanges(env.variables, out.env));
      return out;
    };
    let draft = req;
    if (hasScript(draft.preScript)) {
      const out = await run("pre", draft.preScript, draftToScriptRequest(draft));
      if (out.error) return fail(`Pre-request script failed: ${out.error}`);
      draft = applyRequestChanges(draft, out.request);
    }
    const built = buildRequest(draft, [...varsFor(opts.envIds, req.id), ...opts.extraVars]);
    const invalid = validateUrl(built.url, built.missing);
    if (invalid) return fail(invalid, built.method, built.url);
    const st = useSettingsStore.getState();
    const record = { request: structuredClone(req), url: built.url, environments: collections.flatMap((c) => c.environments).filter((e) => opts.envIds.includes(e.id)).map((e) => e.name) };
    try {
      const response = await sendRequest({ requestId, method: built.method, url: built.url, headers: built.headers, body: built.body, multipart: built.multipart, timeoutMs: st.timeoutSec * 1000, followRedirects: st.followRedirects, verifySsl: st.verifySsl, proxy: st.proxy });
      useHistoryStore.getState().add({ ...record, status: response.status, statusText: response.statusText, error: null, timeMs: response.timeMs, sizeBytes: response.sizeBytes });
      if (hasScript(draft.postScript)) {
        const out = await run("post", draft.postScript, builtToScriptRequest(built), response);
        if (out.error) return fail(`Post-response script failed: ${out.error}`, built.method, built.url);
      }
      return { response, method: built.method, url: built.url };
    } catch (e) {
      return fail(message(e), built.method, built.url);
    }
  } catch (e) {
    return fail(message(e));
  } finally {
    opts.signal?.removeEventListener("abort", onAbort);
  }
}

export function realDeps(): FlowDeps {
  return {
    executeRequest,
    getRequest: (id) => findRequest(useCollectionStore.getState().collections, id)?.request,
    getFlow: (id) => useFlowStore.getState().flows.find((f) => f.id === id),
    variables: (envIds) => varsFor(envIds),
    applyOutputs(outputs, where) {
      const savedTo: Record<string, string | null> = {};
      // A variable saved into an environment is read from there, so a kept copy would keep shadowing it after the environment is switched.
      const inSession: Record<string, string> = where.session ? { ...outputs } : {};
      if (where.saveToEnv) {
        const { collections, selected } = useEnvStore.getState();
        // Each variable goes to the highest-priority selected environment that already has it, else to the highest-priority one.
        const byEnv = new Map<string, Record<string, string>>();
        for (const [key, value] of Object.entries(outputs)) {
          const env = envForVariable(collections, selected, key);
          if (env) byEnv.set(env.id, { ...byEnv.get(env.id), [key]: value });
          const owner = env ? collections.find((c) => c.environments.some((e) => e.id === env.id)) : undefined;
          savedTo[key] = env ? `${owner ? `${owner.name} / ` : ""}${env.name}` : null;
          if (env) delete inSession[key];
        }
        // Drop a copy left by an earlier run or script.
        const kept = { ...useScriptVars.getState().vars };
        for (const [key, to] of Object.entries(savedTo)) if (to) delete kept[key];
        useScriptVars.getState().replace(kept);
        for (const [envId, vars] of byEnv) {
          const env = useEnvStore.getState().collections.flatMap((c) => c.environments).find((e) => e.id === envId)!;
          useEnvStore.getState().setVariables(envId, applyEnvChanges(env.variables, { ...Object.fromEntries(env.variables.filter((v) => v.key.trim()).map((v) => [v.key, v.value])), ...vars }));
        }
      }
      if (Object.keys(inSession).length) useScriptVars.getState().replace({ ...useScriptVars.getState().vars, ...inSession });
      return savedTo;
    },
    async evalExpression(code, steps, prev, scope) {
      // The same variables and environment the rest of the flow sees, including ones set by blocks during this run.
      const env = writableEnv(useEnvStore.getState().collections, scope.envIds);
      return evalFlowExpression(await engine(), code, steps, prev, resolvedToMap(scope.vars), env ? { name: env.name, variables: varsToMap(env.variables) } : null);
    },
  };
}

/** Run a flow with the environments selected in the app. */
export function runFlowNow(flow: Flow, opts: Omit<RunOptions, "envIds"> = {}): Promise<FlowRunResult> {
  return runFlow(flow, realDeps(), { ...opts, envIds: useEnvStore.getState().selected });
}

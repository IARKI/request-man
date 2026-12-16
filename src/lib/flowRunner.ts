import { requestTexts } from "./buildRequest";
import { describeCondition, evaluateCondition, type EvalContext } from "./flowConditions";
import { makeStepData, stepVariables } from "./flowRefs";
import type { Branch, Flow, FlowBlock, FlowRunResult, RequestBlock, StepData, TraceStep } from "./flowTypes";
import { interpolate, type ResolvedVar } from "./resolve";
import type { HttpResponse, RequestItem } from "./types";

/** What running one request produced. Failures to get a response come back as `error`, never as a throw. */
export interface ExecResult {
  response?: HttpResponse;
  error?: string;
  method: string;
  url: string;
}

/** Everything the runner needs from the app, so it can be tested without a network or the stores. */
export interface FlowDeps {
  /** Run pre-script, send, post-script for one request. `extraVars` carry {{steps.…}} values already filled in. */
  executeRequest: (req: RequestItem, opts: { envIds: string[]; extraVars: ResolvedVar[]; signal?: AbortSignal }) => Promise<ExecResult>;
  getRequest: (id: string) => RequestItem | undefined;
  getFlow: (id: string) => Flow | undefined;
  /** Variables in effect for the given environments, including script variables. */
  variables: (envIds: string[]) => ResolvedVar[];
  /** Make a Final block's outputs available. Called whenever a Final block is reached. */
  applyOutputs: (outputs: Record<string, string>, where: { session: boolean; saveToEnv: boolean }) => Record<string, string | null> | void;
  /** Evaluate a JavaScript expression with access to the steps so far. */
  evalExpression?: (code: string, steps: Record<string, StepData>, prev: string | null, scope: { envIds: string[]; vars: ResolvedVar[] }) => Promise<boolean>;
  now?: () => number;
}

export interface RunOptions {
  /** Environments blocks use when they do not choose their own. */
  envIds: string[];
  signal?: AbortSignal;
  maxSteps?: number;
  /** Called after each block finishes, for showing progress. */
  onStep?: (t: TraceStep) => void;
  /** Flow ids being run right now, to stop a pre-flow from running itself. Used internally. */
  stack?: string[];
}

export const DEFAULT_MAX_STEPS = 100;

const fail = (message: string, trace: TraceStep[]): FlowRunResult => ({ outcome: "error", finalId: null, message, outputs: {}, trace, error: message });

/** Run a flow from its start to a Final block. */
export async function runFlow(flow: Flow, deps: FlowDeps, opts: RunOptions): Promise<FlowRunResult> {
  const now = deps.now ?? Date.now;
  const trace: TraceStep[] = [];
  const stack = [...(opts.stack ?? []), flow.id];
  const byId = new Map<string, FlowBlock>(flow.blocks.map((b) => [b.id, b]));
  const steps: Record<string, StepData> = {};
  let prev: string | null = null;
  /** Variables set by Set variable blocks in this run, visible to every block after them. */
  const local: Record<string, string> = {};
  const localVars = (): ResolvedVar[] => Object.entries(local).map(([key, value]) => ({ key, value, secret: false, from: { collection: "", environment: "Flow variables", color: "#a78bfa" }, overrides: [] }));
  const emit = (t: TraceStep) => {
    trace.push(t);
    opts.onStep?.(t);
  };

  let current: string | null = flow.start;
  const max = opts.maxSteps ?? DEFAULT_MAX_STEPS;
  for (let n = 0; ; n++) {
    if (opts.signal?.aborted) return fail("The run was cancelled.", trace);
    if (current === null) return fail("The flow reached a block that is not connected to anything.", trace);
    if (n >= max) return fail(`The flow ran more than ${max} blocks and was stopped.`, trace);
    const block = byId.get(current);
    if (!block) return fail("The flow points at a block that no longer exists.", trace);
    const startedAt = now();

    if (block.type === "request") {
      const resolved = resolveRequest(block, deps);
      if ("error" in resolved) {
        emit({ type: "request", blockId: block.id, key: block.key, startedAt, durationMs: 0, method: "", url: "", status: null, error: resolved.error, step: null });
        if (block.onError) {
          current = block.onError;
          continue;
        }
        return fail(`${block.key}: ${resolved.error}`, trace);
      }
      const envIds = block.env.mode === "choose" ? block.env.envIds : opts.envIds;

      // A linked request may bring its own flow along, if the block asks for it.
      if (block.source.kind === "linked" && block.source.runOwnPreFlow && resolved.request.preFlow) {
        const pre = await runPreFlow(resolved.request, deps, { ...opts, envIds, stack });
        if (pre) {
          emit({ type: "request", blockId: block.id, key: block.key, startedAt, durationMs: now() - startedAt, method: "", url: "", status: null, error: pre, step: null });
          if (block.onError) {
            current = block.onError;
            continue;
          }
          return fail(`${block.key}: ${pre}`, trace);
        }
      }

      const extraVars = [...localVars(), ...stepVariables(requestTexts(resolved.request), steps, prev)];
      const result = await deps.executeRequest(resolved.request, { envIds, extraVars, signal: opts.signal });
      const durationMs = now() - startedAt;
      if (result.error !== undefined || !result.response) {
        const error = result.error ?? "No response.";
        emit({ type: "request", blockId: block.id, key: block.key, startedAt, durationMs, method: result.method, url: result.url, status: null, error, step: null });
        if (opts.signal?.aborted) return fail("The run was cancelled.", trace);
        if (block.onError) {
          current = block.onError;
          continue;
        }
        return fail(`${block.key}: ${error}`, trace);
      }
      const step = makeStepData(block.key, result.response);
      steps[block.key] = step;
      prev = block.key;
      emit({ type: "request", blockId: block.id, key: block.key, startedAt, durationMs, method: result.method, url: result.url, status: step.status, error: null, step });
      current = block.next;
      continue;
    }

    if (block.type === "decision") {
      const envIds = opts.envIds;
      const vars = [...deps.variables(envIds), ...localVars()];
      const ctx = evalContext(steps, prev, vars, deps, envIds);
      const evaluated: Extract<TraceStep, { type: "decision" }>["branches"] = [];
      let taken: Branch | null = null;
      for (const br of block.branches) {
        const conds = [];
        for (const c of br.conditions) {
          const e = await evaluateCondition(c, ctx);
          conds.push({ text: describeCondition(c), passed: e.passed, actual: e.actual, ...(e.error ? { error: e.error } : {}) });
        }
        const matched = br.conditions.length > 0 && (br.match === "all" ? conds.every((c) => c.passed) : conds.some((c) => c.passed));
        evaluated.push({ id: br.id, name: br.name, matched, conditions: conds });
        if (matched && !taken) taken = br;
      }
      const next = taken ? taken.to : block.else;
      emit({ type: "decision", blockId: block.id, name: block.name, startedAt, durationMs: now() - startedAt, taken: taken ? taken.id : next ? "else" : null, branches: evaluated });
      current = next;
      continue;
    }

    if (block.type === "setvar") {
      const vars = [...deps.variables(opts.envIds), ...localVars()];
      const assigned: Record<string, string> = {};
      const skipped: Record<string, string[]> = {};
      for (const a of block.assignments) {
        const key = a.key.trim();
        if (!key) continue;
        const extra = stepVariables([a.value], steps, prev);
        // Later assignments in the same block may use the earlier ones.
        const r = interpolate(a.value, [...vars, ...localVars(), ...extra]);
        // A value that still holds an unknown {{reference}} (for example a step that did not run on this path) is not set, so it never overwrites a good value with the reference text.
        if (r.missing.length) {
          skipped[key] = r.missing;
          continue;
        }
        assigned[key] = r.text;
        local[key] = r.text;
      }
      const savedTo = Object.keys(assigned).length && (block.useInSession || block.saveToEnv) ? deps.applyOutputs(assigned, { session: block.useInSession, saveToEnv: block.saveToEnv }) : undefined;
      emit({ type: "setvar", blockId: block.id, name: block.name, startedAt, durationMs: now() - startedAt, assigned, session: block.useInSession, ...(block.saveToEnv && savedTo ? { savedTo } : {}), ...(Object.keys(skipped).length ? { skipped } : {}) });
      current = block.next;
      continue;
    }

    // Final
    const vars = [...deps.variables(opts.envIds), ...localVars()];
    const fill = (text: string) => {
      const extra = stepVariables([text], steps, prev);
      return interpolate(text, [...vars, ...extra]);
    };
    const message = fill(block.message).text;
    const outputs: Record<string, string> = {};
    const skipped: Record<string, string[]> = {};
    for (const o of block.outputs) {
      if (!o.key.trim()) continue;
      const r = fill(o.value);
      // Same rule as Set variable: never write an unresolved {{reference}} as a value.
      if (r.missing.length) skipped[o.key.trim()] = r.missing;
      else outputs[o.key.trim()] = r.text;
    }
    const savedTo = Object.keys(outputs).length ? deps.applyOutputs(outputs, { session: block.useInSession, saveToEnv: block.saveToEnv }) : undefined;
    emit({ type: "final", blockId: block.id, name: block.name, startedAt, durationMs: now() - startedAt, outcome: block.outcome, message, outputs, session: block.useInSession, ...(block.saveToEnv && savedTo ? { savedTo } : {}), ...(Object.keys(skipped).length ? { skipped } : {}) });
    return { outcome: block.outcome, finalId: block.id, message, outputs, trace, error: null };
  }
}

function resolveRequest(block: RequestBlock, deps: FlowDeps): { request: RequestItem } | { error: string } {
  if (block.source.kind === "inline") return { request: block.source.request };
  const req = deps.getRequest(block.source.requestId);
  return req ? { request: req } : { error: "The saved request this block points at was deleted." };
}

function evalContext(steps: Record<string, StepData>, prev: string | null, vars: ResolvedVar[], deps: FlowDeps, envIds: string[]): EvalContext {
  const map = new Map(vars.map((v) => [v.key, v.value]));
  return {
    steps,
    prev,
    variable: (name) => map.get(name),
    interpolate: (text) => interpolate(text, [...vars, ...stepVariables([text], steps, prev)]).text,
    expression: deps.evalExpression ? (code) => deps.evalExpression!(code, steps, prev, { envIds, vars }) : undefined,
  };
}

/** Run the flow a request wants before it is sent. Returns an error message, or null when it succeeded. */
export async function runPreFlow(req: RequestItem, deps: FlowDeps, opts: RunOptions): Promise<string | null> {
  const pf = req.preFlow;
  if (!pf) return null;
  if (opts.stack?.includes(pf.flowId)) return "A flow cannot run itself, even through other requests.";
  const flow = deps.getFlow(pf.flowId);
  if (!flow) return "The flow to run first was deleted.";
  const r = await runFlow(flow, deps, opts);
  if (r.outcome === "success") return null;
  return r.outcome === "failure" ? `“${flow.name}” ended with a failure: ${r.message || r.finalId}` : `“${flow.name}” could not finish: ${r.error}`;
}

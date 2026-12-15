import type { RequestItem } from "./types";
import type { Branch, Condition, DecisionBlock, FinalBlock, Flow, FlowBlock, Pos, RequestBlock, SetVarBlock } from "./flowTypes";

const id = () => crypto.randomUUID();

const blankRequest = (name: string): RequestItem => ({ id: id(), name, method: "GET", url: "", params: [], headers: [], body: { type: "none", content: "", fields: [] }, auth: { type: "none" } });

export const newFlow = (name = "New flow"): Flow => ({ id: id(), name, start: null, blocks: [] });

export function newRequestBlock(key: string, pos: Pos): RequestBlock {
  return { id: id(), type: "request", key, source: { kind: "inline", request: blankRequest(key) }, env: { mode: "inherit" }, next: null, onError: null, pos };
}

export const newCondition = (): Condition => ({ id: id(), source: { kind: "status" }, op: "equals", value: "200" });

export const newBranch = (name = "Branch"): Branch => ({ id: id(), name, match: "all", conditions: [newCondition()], to: null });

export const newDecisionBlock = (name: string, pos: Pos): DecisionBlock => ({ id: id(), type: "decision", name, branches: [newBranch("Branch 1")], else: null, pos });

export const newSetVarBlock = (name: string, pos: Pos): SetVarBlock => ({ id: id(), type: "setvar", name, assignments: [{ key: "", value: "" }], useInSession: true, saveToEnv: true, next: null, pos });

export const newFinalBlock = (name: string, outcome: "success" | "failure", pos: Pos): FinalBlock => ({ id: id(), type: "final", name, outcome, message: "", outputs: [], useInSession: true, saveToEnv: true, pos });

/** Step names use only letters, numbers, _ and -. Anything else becomes _. */
export const sanitizeStepName = (name: string): string => name.replace(/[^A-Za-z0-9_-]+/g, "_");

/** A key that is not used by another request block: login, login2, … */
export function uniqueKey(flow: Flow, wanted: string): string {
  const base = sanitizeStepName(wanted) || "step";
  const used = new Set(flow.blocks.filter((b): b is RequestBlock => b.type === "request").map((b) => b.key));
  let k = base;
  for (let n = 2; used.has(k); n++) k = `${base}${n}`;
  return k;
}

/** Every id a block points at. */
export function targetsOf(b: FlowBlock): string[] {
  if (b.type === "request") return [b.next, b.onError].filter((x): x is string => !!x);
  if (b.type === "decision") return [...b.branches.map((br) => br.to), b.else].filter((x): x is string => !!x);
  if (b.type === "setvar") return b.next ? [b.next] : [];
  return [];
}

/** Remove a block and every connection that led to it. */
export function removeBlock(flow: Flow, blockId: string): Flow {
  const drop = (t: string | null) => (t === blockId ? null : t);
  return {
    ...flow,
    start: drop(flow.start),
    blocks: flow.blocks
      .filter((b) => b.id !== blockId)
      .map((b) =>
        b.type === "request"
          ? { ...b, next: drop(b.next), onError: drop(b.onError) }
          : b.type === "setvar"
            ? { ...b, next: drop(b.next) }
            : b.type === "decision"
            ? { ...b, branches: b.branches.map((br) => ({ ...br, to: drop(br.to) })), else: drop(b.else) }
            : b,
      ),
  };
}

/** Bring a flow saved by an older version up to the current shape and drop connections to blocks that no longer exist. */
export function normalizeFlow(f: Flow): Flow {
  const blocks = (f.blocks ?? []).map((b) => {
    if (b.type === "request") return { ...b, env: b.env ?? { mode: "inherit" as const }, next: b.next ?? null, onError: b.onError ?? null, pos: b.pos ?? { x: 0, y: 0 } };
    if (b.type === "decision") return { ...b, branches: (b.branches ?? []).map((br) => ({ ...br, conditions: br.conditions ?? [], match: br.match ?? "all", to: br.to ?? null })), else: b.else ?? null, pos: b.pos ?? { x: 0, y: 0 } };
    if (b.type === "setvar") return { ...b, assignments: b.assignments ?? [], useInSession: b.useInSession ?? true, saveToEnv: b.saveToEnv ?? false, next: b.next ?? null, pos: b.pos ?? { x: 0, y: 0 } };
    return { ...b, outputs: b.outputs ?? [], useInSession: b.useInSession ?? true, saveToEnv: b.saveToEnv ?? false, message: b.message ?? "", pos: b.pos ?? { x: 0, y: 0 } };
  });
  const ids = new Set(blocks.map((b) => b.id));
  const fix = (t: string | null) => (t && ids.has(t) ? t : null);
  return {
    ...f,
    start: fix(f.start ?? null),
    blocks: blocks.map((b) =>
      b.type === "request"
        ? { ...b, next: fix(b.next), onError: fix(b.onError) }
        : b.type === "setvar"
          ? { ...b, next: fix(b.next) }
          : b.type === "decision"
          ? { ...b, branches: b.branches.map((br) => ({ ...br, to: fix(br.to) })), else: fix(b.else) }
          : b,
    ),
  };
}

/** A copy with fresh ids everywhere, keeping the connections between its blocks. */
export function cloneFlow(f: Flow, name = `${f.name} copy`): Flow {
  const map = new Map<string, string>(f.blocks.map((b) => [b.id, crypto.randomUUID()]));
  const to = (t: string | null) => (t ? (map.get(t) ?? null) : null);
  return {
    ...structuredClone(f),
    id: crypto.randomUUID(),
    name,
    start: to(f.start),
    blocks: structuredClone(f.blocks).map((b): FlowBlock => {
      const id = map.get(b.id)!;
      if (b.type === "request") return { ...b, id, next: to(b.next), onError: to(b.onError), source: b.source.kind === "inline" ? { ...b.source, request: { ...b.source.request, id: crypto.randomUUID() } } : b.source };
      if (b.type === "setvar") return { ...b, id, next: to(b.next) };
      if (b.type === "decision") return { ...b, id, else: to(b.else), branches: b.branches.map((br) => ({ ...br, id: crypto.randomUUID(), to: to(br.to), conditions: br.conditions.map((c) => ({ ...c, id: crypto.randomUUID() })) })) };
      return { ...b, id };
    }),
  };
}

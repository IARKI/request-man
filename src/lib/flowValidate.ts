import { requestTexts } from "./buildRequest";
import { referencedSteps } from "./flowRefs";
import { extractVariables } from "./resolve";
import type { Condition, Flow, FlowBlock, RequestBlock } from "./flowTypes";
import { targetsOf } from "./flowModel";
import type { RequestItem } from "./types";

export interface Issue {
  level: "error" | "warning";
  blockId?: string;
  message: string;
}

export const KEY_PATTERN = /^[A-Za-z0-9_-]+$/;
/** Names that already mean something in {{steps.…}} / {{prev.…}}. */
const RESERVED = new Set(["prev", "steps"]);

export interface ValidateContext {
  /** Look up a saved request for linked blocks. */
  getRequest: (id: string) => RequestItem | undefined;
}

const blockLabel = (b: FlowBlock) => (b.type === "request" ? b.key : b.name);

/** Ids reachable from `from` by following connections. */
export function reachableFrom(flow: Flow, from: string | null): Set<string> {
  const byId = new Map(flow.blocks.map((b) => [b.id, b]));
  const seen = new Set<string>();
  const stack = from ? [from] : [];
  while (stack.length) {
    const cur = stack.pop()!;
    if (seen.has(cur)) continue;
    seen.add(cur);
    const b = byId.get(cur);
    if (b) stack.push(...targetsOf(b));
  }
  return seen;
}

/** Ids of blocks that can run before `blockId` on some path from the start. */
export function ancestorsOf(flow: Flow, blockId: string): Set<string> {
  const result = new Set<string>();
  for (const b of flow.blocks) {
    if (b.id !== blockId && reachableFrom(flow, b.id).has(blockId)) result.add(b.id);
  }
  return result;
}

function hasCycle(flow: Flow): boolean {
  const byId = new Map(flow.blocks.map((b) => [b.id, b]));
  const state = new Map<string, 1 | 2>();
  const visit = (id: string): boolean => {
    if (state.get(id) === 2) return false;
    if (state.get(id) === 1) return true;
    state.set(id, 1);
    const b = byId.get(id);
    if (b && targetsOf(b).some(visit)) return true;
    state.set(id, 2);
    return false;
  };
  return flow.blocks.some((b) => visit(b.id));
}

const conditionTexts = (c: Condition): string[] => [c.value, c.source.kind === "expression" ? c.source.code : ""];

/** Text in a block that may refer to earlier steps. */
function referencingTexts(b: FlowBlock): string[] {
  if (b.type === "request") return b.source.kind === "inline" ? requestTexts(b.source.request) : [];
  if (b.type === "decision") return b.branches.flatMap((br) => br.conditions.flatMap(conditionTexts));
  if (b.type === "setvar") return b.assignments.map((a) => a.value);
  return [b.message, ...b.outputs.map((o) => o.value)];
}

export function validateFlow(flow: Flow, ctx: ValidateContext): Issue[] {
  const issues: Issue[] = [];
  const err = (message: string, blockId?: string) => issues.push({ level: "error", message, blockId });
  const warn = (message: string, blockId?: string) => issues.push({ level: "warning", message, blockId });
  const ids = new Set(flow.blocks.map((b) => b.id));
  const requests = flow.blocks.filter((b): b is RequestBlock => b.type === "request");

  if (flow.blocks.length === 0) {
    err("The flow is empty. Add a Request block and a Final block.");
    return issues;
  }
  if (!flow.start) err("Start is not connected to a block.");
  else if (!ids.has(flow.start)) err("Start points at a block that no longer exists.");
  if (!flow.blocks.some((b) => b.type === "final")) err("Add a Final block so the flow can end.");

  const seenKeys = new Map<string, number>();
  for (const r of requests) seenKeys.set(r.key, (seenKeys.get(r.key) ?? 0) + 1);

  for (const b of flow.blocks) {
    if (b.type !== "request" && !KEY_PATTERN.test(b.name)) err(`"${b.name}" is not a valid block name. Use only letters, numbers, _ and -.`, b.id);
    for (const t of targetsOf(b)) if (!ids.has(t)) err(`${blockLabel(b)} points at a block that no longer exists.`, b.id);

    if (b.type === "request") {
      if (!KEY_PATTERN.test(b.key)) err(`"${b.key}" is not a valid name. Use only letters, numbers, _ and -.`, b.id);
      else if (RESERVED.has(b.key)) err(`"${b.key}" is reserved. Pick another name.`, b.id);
      else if ((seenKeys.get(b.key) ?? 0) > 1) err(`Another request block is also named "${b.key}".`, b.id);
      if (!b.next) err(`${b.key}: connect the Done port to the next block.`, b.id);
      if (b.source.kind === "linked") {
        const req = ctx.getRequest(b.source.requestId);
        if (!req) err(`${b.key}: the saved request it points at was deleted.`, b.id);
        else if (!req.url.trim()) warn(`${b.key}: the saved request has no URL yet.`, b.id);
      } else if (!b.source.request.url.trim()) err(`${b.key}: the request has no URL.`, b.id);
      if (b.env.mode === "choose" && b.env.envIds.length === 0) warn(`${b.key}: no environment is chosen, so it uses none.`, b.id);
    }

    if (b.type === "decision") {
      if (b.branches.length === 0) err(`${b.name}: add at least one branch.`, b.id);
      for (const br of b.branches) {
        if (!br.to) err(`${b.name} / ${br.name}: connect this branch to a block.`, b.id);
        if (br.conditions.length === 0) err(`${b.name} / ${br.name}: add a condition, or it can never match.`, b.id);
        for (const c of br.conditions) {
          if (c.source.kind === "body" && c.source.path.trim() === "" && !["isEmpty", "exists", "notExists"].includes(c.op)) warn(`${b.name} / ${br.name}: a body condition has no path, so it compares the whole body.`, b.id);
          if (c.op === "matches") {
            try {
              new RegExp(c.value);
            } catch {
              err(`${b.name} / ${br.name}: "${c.value}" is not a valid pattern.`, b.id);
            }
          }
        }
      }
      if (!b.else) err(`${b.name}: connect Else, which runs when no branch matches.`, b.id);
    }

    if (b.type === "setvar") {
      if (!b.next) err(`${b.name}: connect this block to the next block.`, b.id);
      if (b.assignments.length === 0) warn(`${b.name}: it sets no variables.`, b.id);
      const keys = new Set<string>();
      for (const a of b.assignments) {
        if (!a.key.trim()) err(`${b.name}: a variable has no name.`, b.id);
        else if (!/^[\w.-]+$/.test(a.key.trim())) err(`${b.name}: "${a.key}" is not a valid variable name.`, b.id);
        else if (keys.has(a.key.trim())) err(`${b.name}: "${a.key}" is listed twice.`, b.id);
        keys.add(a.key.trim());
      }
    }

    if (b.type === "final") {
      const keys = new Set<string>();
      for (const o of b.outputs) {
        if (!o.key.trim()) err(`${b.name}: an output variable has no name.`, b.id);
        else if (keys.has(o.key)) err(`${b.name}: "${o.key}" is listed twice.`, b.id);
        keys.add(o.key);
      }
    }
  }

  if (flow.blocks.every((b) => ids.has(b.id)) && hasCycle(flow)) err("The flow loops back on itself. Version 1 does not support loops.");

  // Blocks the run can never reach.
  const reach = reachableFrom(flow, flow.start && ids.has(flow.start) ? flow.start : null);
  for (const b of flow.blocks) if (!reach.has(b.id)) warn(`${blockLabel(b)} is not connected to the start, so it never runs.`, b.id);

  // References to steps that do not exist or cannot have run yet.
  const byKey = new Map(requests.map((r) => [r.key, r]));
  for (const b of flow.blocks) {
    const before = ancestorsOf(flow, b.id);
    // {{auth.body.token}} instead of {{steps.auth.body.token}}: the step name needs "steps." in front.
    for (const name of new Set(referencingTexts(b).flatMap(extractVariables))) {
      const m = /^([\w-]+)\.(?:status|statusText|ok|time|timeMs|size|body|json|header)(?:\.|$)/.exec(name);
      if (m && byKey.has(m[1]) && m[1] !== "steps" && m[1] !== "prev") err(`${blockLabel(b)} uses {{${name}}}, but a step’s response is read as {{steps.${name}}}.`, b.id);
    }
    for (const key of new Set(referencingTexts(b).flatMap(referencedSteps))) {
      const target = byKey.get(key);
      if (!target) err(`${blockLabel(b)} uses {{steps.${key}…}} but no request block is named "${key}".`, b.id);
      else if (target.id === b.id || !before.has(target.id)) warn(`${blockLabel(b)} uses {{steps.${key}…}}, which is not guaranteed to have run before it.`, b.id);
    }
    if (b.type === "decision") {
      for (const br of b.branches)
        for (const c of br.conditions) {
          const step = "step" in c.source ? c.source.step : undefined;
          if (step && !byKey.has(step)) err(`${b.name} / ${br.name}: no request block is named "${step}".`, b.id);
        }
      if (!requests.some((r) => before.has(r.id)) && b.branches.some((br) => br.conditions.some((c) => ["status", "header", "body", "time"].includes(c.source.kind) && !("step" in c.source && c.source.step)))) {
        warn(`${b.name}: checks a response, but no request runs before it.`, b.id);
      }
    }
  }
  return issues;
}

export const hasErrors = (issues: Issue[]) => issues.some((i) => i.level === "error");

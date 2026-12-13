import type { HttpResponse } from "./types";
import type { StepData } from "./flowTypes";
import { asText, getPath } from "./flowPath";
import { extractVariables, type ResolvedVar } from "./resolve";

export function makeStepData(key: string, r: HttpResponse): StepData {
  let json: unknown;
  if (!r.isBinary && r.body.trim() !== "") {
    try {
      json = JSON.parse(r.body);
    } catch {
      json = undefined;
    }
  }
  return {
    key,
    status: r.status,
    statusText: r.statusText,
    ok: r.status >= 200 && r.status < 300,
    timeMs: r.timeMs,
    size: r.sizeBytes,
    headers: r.headers,
    body: r.body,
    json,
  };
}

/** The part of a response a condition or reference reads. */
export function stepField(step: StepData, field: string): unknown {
  switch (field) {
    case "status":
      return step.status;
    case "statusText":
      return step.statusText;
    case "ok":
      return step.ok;
    case "time":
    case "timeMs":
      return step.timeMs;
    case "size":
      return step.size;
    case "body":
      return step.body;
  }
  if (field.startsWith("body.")) return getPath(step.json, field.slice(5));
  if (field.startsWith("json.")) return getPath(step.json, field.slice(5));
  if (field.startsWith("header.")) {
    const name = field.slice(7).toLowerCase();
    return step.headers.find(([k]) => k.toLowerCase() === name)?.[1];
  }
  return undefined;
}

export const STEP_REF = /^(steps\.([\w-]+)|prev)\.(.+)$/;

/** Resolve `steps.login.body.token` or `prev.status`. Undefined when the step has not run or the field is absent. */
export function resolveStepRef(name: string, steps: Record<string, StepData>, prev: string | null): string | undefined {
  const m = STEP_REF.exec(name);
  if (!m) return undefined;
  const key = m[2] ?? prev;
  const step = key ? steps[key] : undefined;
  return step ? asText(stepField(step, m[3])) : undefined;
}

/** Variables for the step references used in some text, so the normal {{variable}} machinery can fill them in. */
export function stepVariables(texts: string[], steps: Record<string, StepData>, prev: string | null): ResolvedVar[] {
  const out: ResolvedVar[] = [];
  for (const name of new Set(texts.flatMap(extractVariables))) {
    if (!STEP_REF.test(name)) continue;
    const value = resolveStepRef(name, steps, prev);
    if (value !== undefined) out.push({ key: name, value, secret: false, from: { collection: "", environment: "Flow steps", color: "#a78bfa" }, overrides: [] });
  }
  return out;
}

/** Every step key referenced as {{steps.key.…}} in some text. */
export const referencedSteps = (text: string): string[] =>
  [...new Set(extractVariables(text).map((n) => /^steps\.([\w-]+)\./.exec(n)?.[1]).filter((k): k is string => !!k))];

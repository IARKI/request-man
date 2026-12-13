import { asText, getPath } from "./flowPath";
import { stepField } from "./flowRefs";
import type { CondOp, Condition, CondSource, StepData } from "./flowTypes";
import { NO_VALUE_OPS } from "./flowTypes";

export interface EvalContext {
  steps: Record<string, StepData>;
  /** Key of the request run just before the decision. */
  prev: string | null;
  /** Value of a variable by name, or undefined. */
  variable: (name: string) => string | undefined;
  /** Fills in {{variables}} in the value a condition compares with. */
  interpolate: (text: string) => string;
  /** Runs a JavaScript expression. Missing means expressions are not supported here. */
  expression?: (code: string) => Promise<boolean>;
}

export interface Evaluation {
  passed: boolean;
  /** What was found, as text, for the trace. */
  actual: string;
  error?: string;
}

const isNum = (v: unknown): boolean => (typeof v === "number" && Number.isFinite(v)) || (typeof v === "string" && v.trim() !== "" && Number.isFinite(Number(v)));
const num = (v: unknown) => Number(v);
const isEmpty = (v: unknown) => v === undefined || v === null || v === "" || (Array.isArray(v) && v.length === 0) || (typeof v === "object" && v !== null && !Array.isArray(v) && Object.keys(v).length === 0);

function equal(actual: unknown, expected: string): boolean {
  if (isNum(actual) && isNum(expected)) return num(actual) === num(expected);
  return asText(actual) === expected;
}

/** Compare a found value with the expected text. `undefined` means the thing was not there at all. */
export function compare(op: CondOp, actual: unknown, expected: string): boolean {
  const exists = actual !== undefined && actual !== null;
  switch (op) {
    case "exists":
      return exists;
    case "notExists":
      return !exists;
    case "isEmpty":
      return isEmpty(actual);
    case "isNumber":
      return isNum(actual);
    case "isText":
      return typeof actual === "string";
    case "isTrue":
      return actual === true || actual === "true";
    case "isFalse":
      return actual === false || actual === "false";
    case "equals":
      return exists && equal(actual, expected);
    case "notEquals":
      return !(exists && equal(actual, expected));
    case "contains":
      if (Array.isArray(actual)) return actual.some((x) => equal(x, expected));
      return exists && (asText(actual) ?? "").includes(expected);
    case "startsWith":
      return exists && (asText(actual) ?? "").startsWith(expected);
    case "endsWith":
      return exists && (asText(actual) ?? "").endsWith(expected);
    case "matches":
      return exists && new RegExp(expected).test(asText(actual) ?? "");
    case "lt":
      return isNum(actual) && isNum(expected) && num(actual) < num(expected);
    case "lte":
      return isNum(actual) && isNum(expected) && num(actual) <= num(expected);
    case "gt":
      return isNum(actual) && isNum(expected) && num(actual) > num(expected);
    case "gte":
      return isNum(actual) && isNum(expected) && num(actual) >= num(expected);
    case "inRange": {
      const m = /^\s*(-?[\d.]+)\s*(?:-|\.\.|to)\s*(-?[\d.]+)\s*$/.exec(expected);
      return !!m && isNum(actual) && num(actual) >= Number(m[1]) && num(actual) <= Number(m[2]);
    }
    case "oneOf":
      return exists && expected.split(",").some((x) => equal(actual, x.trim()));
  }
}

function read(source: CondSource, ctx: EvalContext): { value: unknown; missingStep?: string } {
  if (source.kind === "variable") return { value: ctx.variable(source.name) };
  if (source.kind === "expression") return { value: undefined };
  const key = source.step ?? ctx.prev;
  const step = key ? ctx.steps[key] : undefined;
  if (!step) return { value: undefined, missingStep: key ?? "(no request has run yet)" };
  if (source.kind === "status") return { value: step.status };
  if (source.kind === "time") return { value: step.timeMs };
  if (source.kind === "header") return { value: stepField(step, `header.${source.name}`) };
  return { value: source.path.trim() === "" ? step.body : getPath(step.json, source.path) };
}

export async function evaluateCondition(c: Condition, ctx: EvalContext): Promise<Evaluation> {
  if (c.source.kind === "expression") {
    if (!ctx.expression) return { passed: false, actual: "", error: "Expressions are not available here." };
    try {
      const passed = await ctx.expression(c.source.code);
      return { passed, actual: String(passed) };
    } catch (e) {
      return { passed: false, actual: "", error: e instanceof Error ? e.message : String(e) };
    }
  }
  const { value, missingStep } = read(c.source, ctx);
  const actual = asText(value) ?? "(not found)";
  const expected = NO_VALUE_OPS.includes(c.op) ? "" : ctx.interpolate(c.value);
  try {
    return { passed: compare(c.op, value, expected), actual, ...(missingStep ? { error: `Step "${missingStep}" has not run.` } : {}) };
  } catch (e) {
    // An invalid regular expression, for example.
    return { passed: false, actual, error: e instanceof Error ? e.message : String(e) };
  }
}

export const OP_TEXT: Record<CondOp, string> = {
  exists: "exists",
  notExists: "does not exist",
  isEmpty: "is empty",
  equals: "=",
  notEquals: "≠",
  contains: "contains",
  startsWith: "starts with",
  endsWith: "ends with",
  matches: "matches",
  lt: "<",
  lte: "≤",
  gt: ">",
  gte: "≥",
  inRange: "in range",
  oneOf: "is one of",
  isNumber: "is a number",
  isText: "is text",
  isTrue: "is true",
  isFalse: "is false",
};

export function describeSource(s: CondSource): string {
  switch (s.kind) {
    case "status":
      return s.step ? `${s.step} status` : "Status";
    case "header":
      return `${s.step ? s.step + " " : ""}header ${s.name}`;
    case "body":
      return `${s.step ? s.step + " " : ""}body ${s.path || "(whole)"}`;
    case "time":
      return `${s.step ? s.step + " " : ""}time`;
    case "variable":
      return `variable ${s.name}`;
    case "expression":
      return "expression";
  }
}

export function describeCondition(c: Condition): string {
  if (c.source.kind === "expression") return c.source.code;
  return [describeSource(c.source), OP_TEXT[c.op], NO_VALUE_OPS.includes(c.op) ? "" : c.value].filter(Boolean).join(" ");
}

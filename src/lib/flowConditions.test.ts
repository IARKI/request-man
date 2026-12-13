import { describe, expect, it } from "vitest";
import { compare, describeCondition, evaluateCondition, type EvalContext } from "./flowConditions";
import type { CondOp, Condition, StepData } from "./flowTypes";

const step = (over: Partial<StepData> = {}): StepData => ({ key: "login", status: 200, statusText: "OK", ok: true, timeMs: 120, size: 50, headers: [["Content-Type", "application/json"]], body: "", json: { token: "abc", n: 3, list: [1, 2], mfa: false, empty: "", nothing: null }, ...over });
const ctx = (over: Partial<EvalContext> = {}): EvalContext => ({ steps: { login: step() }, prev: "login", variable: (n) => ({ env: "staging", limit: "10" })[n], interpolate: (t) => t.replace("{{limit}}", "10"), ...over });
const cond = (source: Condition["source"], op: CondOp, value = ""): Condition => ({ id: "c", source, op, value });
const passed = async (c: Condition, x = ctx()) => (await evaluateCondition(c, x)).passed;

describe("compare", () => {
  it("existence and emptiness", () => {
    expect([compare("exists", "a", ""), compare("exists", null, ""), compare("exists", undefined, ""), compare("notExists", undefined, "")]).toEqual([true, false, false, true]);
    expect([compare("isEmpty", "", ""), compare("isEmpty", [], ""), compare("isEmpty", {}, ""), compare("isEmpty", null, ""), compare("isEmpty", "x", ""), compare("isEmpty", 0, "")]).toEqual([true, true, true, true, false, false]);
  });
  it("equals compares numbers numerically and everything else as text", () => {
    expect([compare("equals", 200, "200"), compare("equals", "200", "200.0"), compare("equals", "a", "a"), compare("equals", true, "true"), compare("equals", undefined, "x")]).toEqual([true, true, true, true, false]);
    expect([compare("notEquals", "a", "b"), compare("notEquals", undefined, "b"), compare("notEquals", "a", "a")]).toEqual([true, true, false]);
  });
  it("text operators, and contains on arrays", () => {
    expect([compare("contains", "hello", "ell"), compare("startsWith", "hello", "he"), compare("endsWith", "hello", "lo"), compare("contains", [1, 2], "2"), compare("contains", undefined, "a")]).toEqual([true, true, true, true, false]);
    expect([compare("matches", "abc-123", "^[a-z]+-\\d+$"), compare("matches", "abc", "^\\d+$")]).toEqual([true, false]);
  });
  it("number comparisons only work on numbers", () => {
    expect([compare("lt", 5, "10"), compare("lte", "10", "10"), compare("gt", 11, "10"), compare("gte", 9, "10"), compare("gt", "abc", "1"), compare("lt", 1, "x")]).toEqual([true, true, true, false, false, false]);
  });
  it("ranges and lists", () => {
    expect([compare("inRange", 204, "200-299"), compare("inRange", 404, "200-299"), compare("inRange", 5, "1..9"), compare("inRange", 5, "nonsense")]).toEqual([true, false, true, false]);
    expect([compare("oneOf", 404, "401, 403, 404"), compare("oneOf", "x", "a,b")]).toEqual([true, false]);
  });
  it("type checks", () => {
    expect([compare("isNumber", 5, ""), compare("isNumber", "5", ""), compare("isNumber", "x", ""), compare("isText", "x", ""), compare("isText", 1, ""), compare("isTrue", true, ""), compare("isTrue", "true", ""), compare("isFalse", false, "")]).toEqual([true, true, false, true, false, true, true, true]);
  });
});

describe("evaluateCondition", () => {
  it("reads status, time and headers of the previous step", async () => {
    expect(await passed(cond({ kind: "status" }, "equals", "200"))).toBe(true);
    expect(await passed(cond({ kind: "status" }, "inRange", "400-499"))).toBe(false);
    expect(await passed(cond({ kind: "time" }, "lt", "500"))).toBe(true);
    expect(await passed(cond({ kind: "header", name: "content-type" }, "contains", "json"))).toBe(true);
    expect(await passed(cond({ kind: "header", name: "x-missing" }, "notExists"))).toBe(true);
  });
  it("reads the body by path", async () => {
    expect(await passed(cond({ kind: "body", path: "token" }, "exists"))).toBe(true);
    expect(await passed(cond({ kind: "body", path: "list.1" }, "equals", "2"))).toBe(true);
    expect(await passed(cond({ kind: "body", path: "mfa" }, "isFalse"))).toBe(true);
    expect(await passed(cond({ kind: "body", path: "nothing" }, "exists"))).toBe(false);
    expect(await passed(cond({ kind: "body", path: "empty" }, "isEmpty"))).toBe(true);
  });
  it("can name another step instead of the previous one", async () => {
    const x = ctx({ steps: { login: step(), profile: step({ key: "profile", status: 404 }) }, prev: "profile" });
    expect(await passed(cond({ kind: "status" }, "equals", "404"), x)).toBe(true);
    expect(await passed(cond({ kind: "status", step: "login" }, "equals", "200"), x)).toBe(true);
  });
  it("reads variables and fills in {{variables}} in the value", async () => {
    expect(await passed(cond({ kind: "variable", name: "env" }, "equals", "staging"))).toBe(true);
    expect(await passed(cond({ kind: "variable", name: "nope" }, "notExists"))).toBe(true);
    expect(await passed(cond({ kind: "body", path: "n" }, "lt", "{{limit}}"))).toBe(true);
  });
  it("explains a step that has not run", async () => {
    const e = await evaluateCondition(cond({ kind: "status", step: "ghost" }, "equals", "200"), ctx());
    expect(e.passed).toBe(false);
    expect(e.error).toMatch(/ghost/);
  });
  it("reports an invalid pattern instead of throwing", async () => {
    const e = await evaluateCondition(cond({ kind: "body", path: "token" }, "matches", "("), ctx());
    expect(e.passed).toBe(false);
    expect(e.error).toBeTruthy();
  });
  it("runs expressions through the supplied evaluator", async () => {
    const x = ctx({ expression: async (code) => code === "yes" });
    expect(await passed(cond({ kind: "expression", code: "yes" }, "equals"), x)).toBe(true);
    expect(await passed(cond({ kind: "expression", code: "no" }, "equals"), x)).toBe(false);
    const e = await evaluateCondition(cond({ kind: "expression", code: "x" }, "equals"), ctx());
    expect(e.error).toMatch(/not available/);
  });
});

describe("describeCondition", () => {
  it("reads like a sentence", () => {
    expect(describeCondition(cond({ kind: "status" }, "equals", "200"))).toBe("Status = 200");
    expect(describeCondition(cond({ kind: "body", path: "token" }, "exists"))).toBe("body token exists");
    expect(describeCondition(cond({ kind: "variable", name: "env" }, "notEquals", "prod"))).toBe("variable env ≠ prod");
  });
});

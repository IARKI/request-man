import { getQuickJS } from "quickjs-emscripten";
import { beforeAll, describe, expect, it } from "vitest";
import { evalFlowExpression } from "./flowExpression";
import { newBranch, newCondition, newDecisionBlock, newFinalBlock, newFlow, newRequestBlock, newSetVarBlock } from "./flowModel";
import { runFlow, runPreFlow, type ExecResult, type FlowDeps } from "./flowRunner";
import type { DecisionBlock, Flow, RequestBlock, TraceStep } from "./flowTypes";
import type { HttpResponse, RequestItem } from "./types";
import type { QuickJSWASMModule } from "quickjs-emscripten-core";

const response = (status: number, body: unknown, headers: [string, string][] = []): HttpResponse => ({
  status, statusText: status === 200 ? "OK" : "Other", headers, body: typeof body === "string" ? body : JSON.stringify(body), isBinary: false, bodyBase64: null, truncated: false, timeMs: 10, sizeBytes: 20,
});
const req = (id: string, url: string, extra: Partial<RequestItem> = {}): RequestItem => ({ id, name: id, method: "GET", url, params: [], headers: [], body: { type: "none", content: "", fields: [] }, auth: { type: "none" }, ...extra });

interface Sent { url: string; envIds: string[]; texts: string }
function deps(replies: Record<string, ExecResult | (() => ExecResult)>, over: Partial<FlowDeps> = {}) {
  const sent: Sent[] = [];
  const outputs: { o: Record<string, string>; where: { session: boolean; saveToEnv: boolean } }[] = [];
  const d: FlowDeps = {
    executeRequest: async (r, o) => {
      sent.push({ url: r.url, envIds: o.envIds, texts: o.extraVars.map((v) => `${v.key}=${v.value}`).join("&") });
      const reply = replies[r.url];
      if (!reply) return { error: `no reply for ${r.url}`, method: r.method, url: r.url };
      return typeof reply === "function" ? reply() : reply;
    },
    getRequest: () => undefined,
    getFlow: () => undefined,
    variables: () => [{ key: "env", value: "staging", secret: false, from: { collection: "", environment: "Staging", color: "" }, overrides: [] }],
    applyOutputs: (o, where) => {
      outputs.push({ o, where });
      return Object.fromEntries(Object.keys(o).map((k) => [k, k === "path" ? null : "Acme / Staging"]));
    },
    ...over,
  };
  return { d, sent, outputs };
}
const ok = (url: string, status: number, body: unknown, headers: [string, string][] = []): ExecResult => ({ method: "GET", url, response: response(status, body, headers) });

/** login → decision(status 200 and token → ok final | status 401 → retry? no: else → bad) */
function authFlow() {
  const login = newRequestBlock("login", { x: 0, y: 0 });
  (login.source as { kind: "inline"; request: RequestItem }).request = req("r1", "https://x.test/login");
  const dec = newDecisionBlock("Result", { x: 0, y: 0 });
  const good = newFinalBlock("Authorized", "success", { x: 0, y: 0 });
  good.message = "Hello {{steps.login.body.user}}";
  good.outputs = [{ key: "token", value: "{{steps.login.body.token}}" }, { key: "status", value: "{{prev.status}}" }];
  good.saveToEnv = true;
  const bad = newFinalBlock("Rejected", "failure", { x: 0, y: 0 });
  const unreachable = newFinalBlock("Unreachable", "failure", { x: 0, y: 0 });
  login.next = dec.id;
  login.onError = unreachable.id;
  dec.branches = [{ ...newBranch("OK"), conditions: [{ ...newCondition(), source: { kind: "status" }, op: "equals", value: "200" }, { ...newCondition(), source: { kind: "body", path: "token" }, op: "exists", value: "" }], to: good.id }];
  dec.else = bad.id;
  const flow: Flow = { ...newFlow("Authorize"), start: login.id, blocks: [login, dec, good, bad, unreachable] };
  return { flow, login, dec, good, bad, unreachable };
}

describe("runFlow", () => {
  it("follows the matching branch and passes the response on", async () => {
    const { flow, good } = authFlow();
    const { d, sent, outputs } = deps({ "https://x.test/login": ok("https://x.test/login", 200, { token: "t-1", user: "ana" }) });
    const steps: TraceStep[] = [];
    const r = await runFlow(flow, d, { envIds: ["e1"], onStep: (t) => steps.push(t) });
    expect(r.outcome).toBe("success");
    expect(r.finalId).toBe(good.id);
    expect(r.message).toBe("Hello ana");
    expect(r.outputs).toEqual({ token: "t-1", status: "200" });
    expect(outputs).toEqual([{ o: { token: "t-1", status: "200" }, where: { session: true, saveToEnv: true } }]);
    expect(sent).toHaveLength(1);
    expect(sent[0].envIds).toEqual(["e1"]);
    expect(r.trace.map((t) => t.type)).toEqual(["request", "decision", "final"]);
    expect(steps).toHaveLength(3);
    const dec = r.trace[1] as Extract<TraceStep, { type: "decision" }>;
    expect(dec.taken).toBe(flow.blocks[1].type === "decision" ? (flow.blocks[1] as DecisionBlock).branches[0].id : "");
    expect(dec.branches[0].conditions.map((c) => c.passed)).toEqual([true, true]);
  });

  it("takes Else when no branch matches", async () => {
    const { flow, bad } = authFlow();
    const { d } = deps({ "https://x.test/login": ok("https://x.test/login", 401, { error: "nope" }) });
    const r = await runFlow(flow, d, { envIds: [] });
    expect(r.outcome).toBe("failure");
    expect(r.finalId).toBe(bad.id);
    expect((r.trace[1] as Extract<TraceStep, { type: "decision" }>).taken).toBe("else");
  });

  it("uses the Failed port when the request itself fails", async () => {
    const { flow, unreachable } = authFlow();
    const { d } = deps({ "https://x.test/login": { error: "connection refused", method: "GET", url: "https://x.test/login" } });
    const r = await runFlow(flow, d, { envIds: [] });
    expect(r.outcome).toBe("failure");
    expect(r.finalId).toBe(unreachable.id);
    expect((r.trace[0] as Extract<TraceStep, { type: "request" }>).error).toBe("connection refused");
  });

  it("ends in an error when a failed request has no Failed connection", async () => {
    const { flow, login } = authFlow();
    (flow.blocks[0] as RequestBlock).onError = null;
    const { d } = deps({ "https://x.test/login": { error: "timeout", method: "GET", url: "u" } });
    const r = await runFlow(flow, d, { envIds: [] });
    expect(r.outcome).toBe("error");
    expect(r.error).toBe(`${login.key}: timeout`);
  });

  it("chains requests: a later request reads {{steps.…}} from an earlier one", async () => {
    const a = newRequestBlock("a", { x: 0, y: 0 });
    (a.source as { kind: "inline"; request: RequestItem }).request = req("ra", "https://x.test/a");
    const b = newRequestBlock("b", { x: 0, y: 0 });
    (b.source as { kind: "inline"; request: RequestItem }).request = req("rb", "https://x.test/users/{{steps.a.body.id}}/{{prev.header.x-token}}");
    b.env = { mode: "choose", envIds: ["prod"] };
    const fin = newFinalBlock("Done", "success", { x: 0, y: 0 });
    a.next = b.id;
    b.next = fin.id;
    const flow: Flow = { ...newFlow("Chain"), start: a.id, blocks: [a, b, fin] };
    const { d, sent } = deps({
      "https://x.test/a": ok("https://x.test/a", 200, { id: 42 }, [["X-Token", "tk"]]),
      "https://x.test/users/{{steps.a.body.id}}/{{prev.header.x-token}}": ok("u", 200, {}),
    });
    const r = await runFlow(flow, d, { envIds: ["staging"] });
    expect(r.outcome).toBe("success");
    expect(sent[1].texts).toBe("steps.a.body.id=42&prev.header.x-token=tk");
    expect(sent[0].envIds).toEqual(["staging"]);
    expect(sent[1].envIds).toEqual(["prod"]);
  });

  it("Set variable: later blocks see the values, and session/env flags are passed on", async () => {
    const a = newRequestBlock("a", { x: 0, y: 0 });
    (a.source as { kind: "inline"; request: RequestItem }).request = req("ra", "https://x.test/a");
    const set = newSetVarBlock("Set", { x: 0, y: 0 });
    set.assignments = [{ key: "uid", value: "{{steps.a.body.id}}" }, { key: "path", value: "/u/{{uid}}/{{env}}" }];
    const b = newRequestBlock("b", { x: 0, y: 0 });
    (b.source as { kind: "inline"; request: RequestItem }).request = req("rb", "https://x.test/b");
    const fin = newFinalBlock("Done", "success", { x: 0, y: 0 });
    fin.message = "{{path}}";
    a.next = set.id;
    set.next = b.id;
    b.next = fin.id;
    const flow: Flow = { ...newFlow("Set"), start: a.id, blocks: [a, set, b, fin] };
    const { d, sent, outputs } = deps({ "https://x.test/a": ok("a", 200, { id: 7 }), "https://x.test/b": ok("b", 200, {}) });
    const r = await runFlow(flow, d, { envIds: [] });
    expect(r.outcome).toBe("success");
    expect(sent[1].texts).toBe("uid=7&path=/u/7/staging");
    expect(r.message).toBe("/u/7/staging");
    expect(r.trace.map((t) => t.type)).toEqual(["request", "setvar", "request", "final"]);
    expect(outputs[0]).toEqual({ o: { uid: "7", path: "/u/7/staging" }, where: { session: true, saveToEnv: true } });
    const t = r.trace.find((x) => x.type === "setvar");
    expect(t).toMatchObject({ session: true, savedTo: { uid: "Acme / Staging", path: null } });
  });

  it("never writes an unresolved {{reference}} as a value, in Set variable or Final", async () => {
    const set = newSetVarBlock("Set", { x: 0, y: 0 });
    set.assignments = [{ key: "token", value: "{{steps.login.body.token}}" }, { key: "ok", value: "yes" }];
    const fin = newFinalBlock("Done", "success", { x: 0, y: 0 });
    fin.outputs = [{ key: "again", value: "{{steps.login.body.token}}" }, { key: "fine", value: "1" }];
    set.next = fin.id;
    const { d, outputs } = deps({});
    const r = await runFlow({ ...newFlow("S"), start: set.id, blocks: [set, fin] }, d, { envIds: [] });
    expect(outputs.map((o) => o.o)).toEqual([{ ok: "yes" }, { fine: "1" }]);
    expect(r.trace[0]).toMatchObject({ type: "setvar", assigned: { ok: "yes" }, skipped: { token: ["steps.login.body.token"] } });
    expect(r.trace[1]).toMatchObject({ type: "final", outputs: { fine: "1" }, skipped: { again: ["steps.login.body.token"] } });
  });

  it("Set variable with both flags off keeps values to this run only", async () => {
    const set = newSetVarBlock("Set", { x: 0, y: 0 });
    set.useInSession = false;
    set.saveToEnv = false;
    set.assignments = [{ key: "k", value: "v" }];
    const fin = newFinalBlock("Done", "success", { x: 0, y: 0 });
    fin.message = "{{k}}";
    set.next = fin.id;
    const { d, outputs } = deps({});
    const r = await runFlow({ ...newFlow("S"), start: set.id, blocks: [set, fin] }, d, { envIds: [] });
    expect(r.message).toBe("v");
    expect(outputs).toEqual([]);
  });

  it("matches with any, and ignores branches that have no conditions", async () => {
    const { flow, dec, good } = authFlow();
    (flow.blocks[1] as DecisionBlock).branches = [
      { ...newBranch("empty"), conditions: [], to: dec.else },
      { ...newBranch("either"), match: "any", conditions: [{ ...newCondition(), source: { kind: "status" }, op: "equals", value: "500" }, { ...newCondition(), source: { kind: "status" }, op: "equals", value: "200" }], to: good.id },
    ];
    const { d } = deps({ "https://x.test/login": ok("u", 200, { token: "t" }) });
    expect((await runFlow(flow, d, { envIds: [] })).finalId).toBe(good.id);
  });

  it("stops on a dangling connection, a missing block and the step limit", async () => {
    const { flow } = authFlow();
    const { d } = deps({ "https://x.test/login": ok("u", 200, { token: "t" }) });
    (flow.blocks[1] as DecisionBlock).branches[0].to = null;
    expect((await runFlow(flow, d, { envIds: [] })).error).toMatch(/not connected/);
    expect((await runFlow({ ...flow, start: "ghost" }, d, { envIds: [] })).error).toMatch(/no longer exists/);
    const loop = authFlow().flow;
    const lg = loop.blocks[0] as RequestBlock;
    lg.next = lg.id;
    const r = await runFlow(loop, deps({ "https://x.test/login": ok("u", 200, {}) }).d, { envIds: [], maxSteps: 5 });
    expect(r.error).toMatch(/more than 5 blocks/);
  });

  it("stops when cancelled", async () => {
    const { flow } = authFlow();
    const c = new AbortController();
    c.abort();
    const r = await runFlow(flow, deps({}).d, { envIds: [], signal: c.signal });
    expect(r.error).toMatch(/cancelled/);
  });

  it("runs a linked request from the saved copy, and reports one that was deleted", async () => {
    const a = newRequestBlock("a", { x: 0, y: 0 });
    a.source = { kind: "linked", requestId: "saved", runOwnPreFlow: false };
    const fin = newFinalBlock("Done", "success", { x: 0, y: 0 });
    a.next = fin.id;
    const flow: Flow = { ...newFlow("L"), start: a.id, blocks: [a, fin] };
    const { d, sent } = deps({ "https://x.test/saved": ok("u", 200, {}) }, { getRequest: (id) => (id === "saved" ? req("saved", "https://x.test/saved") : undefined) });
    expect((await runFlow(flow, d, { envIds: [] })).outcome).toBe("success");
    expect(sent[0].url).toBe("https://x.test/saved");
    const gone = await runFlow(flow, deps({}).d, { envIds: [] });
    expect(gone.error).toMatch(/was deleted/);
  });

  it("a linked block runs the request's own flow only when asked to", async () => {
    // pre-flow P: one request then a final.
    const p = newRequestBlock("pre", { x: 0, y: 0 });
    (p.source as { kind: "inline"; request: RequestItem }).request = req("rp", "https://x.test/pre");
    const pfin = newFinalBlock("Ready", "success", { x: 0, y: 0 });
    p.next = pfin.id;
    const pre: Flow = { ...newFlow("P"), id: "P", start: p.id, blocks: [p, pfin] };

    const mk = (runOwn: boolean) => {
      const a = newRequestBlock("a", { x: 0, y: 0 });
      a.source = { kind: "linked", requestId: "saved", runOwnPreFlow: runOwn };
      const fin = newFinalBlock("Done", "success", { x: 0, y: 0 });
      a.next = fin.id;
      return { ...newFlow("Main"), start: a.id, blocks: [a, fin] } as Flow;
    };
    const saved = req("saved", "https://x.test/saved", { preFlow: { flowId: "P", when: "every", onFailure: "stop" } });
    const replies = { "https://x.test/pre": ok("u", 200, {}), "https://x.test/saved": ok("u", 200, {}) };
    const over = { getRequest: () => saved, getFlow: (id: string) => (id === "P" ? pre : undefined) };

    const off = deps(replies, over);
    await runFlow(mk(false), off.d, { envIds: [] });
    expect(off.sent.map((s) => s.url)).toEqual(["https://x.test/saved"]);

    const on = deps(replies, over);
    await runFlow(mk(true), on.d, { envIds: [] });
    expect(on.sent.map((s) => s.url)).toEqual(["https://x.test/pre", "https://x.test/saved"]);
  });
});

describe("runPreFlow", () => {
  const simple = (id: string, outcome: "success" | "failure"): Flow => {
    const fin = newFinalBlock("F", outcome, { x: 0, y: 0 });
    fin.message = "because";
    return { ...newFlow(id), id, start: fin.id, blocks: [fin] };
  };
  it("returns null on success and a reason otherwise", async () => {
    const r = req("r", "u", { preFlow: { flowId: "ok", when: "every", onFailure: "stop" } });
    const flows: Record<string, Flow> = { ok: simple("ok", "success"), bad: simple("bad", "failure") };
    const d = deps({}, { getFlow: (id) => flows[id] }).d;
    expect(await runPreFlow(r, d, { envIds: [] })).toBeNull();
    expect(await runPreFlow({ ...r, preFlow: { ...r.preFlow!, flowId: "bad" } }, d, { envIds: [] })).toMatch(/ended with a failure: because/);
    expect(await runPreFlow({ ...r, preFlow: { ...r.preFlow!, flowId: "none" } }, d, { envIds: [] })).toMatch(/was deleted/);
    expect(await runPreFlow(req("x", "u"), d, { envIds: [] })).toBeNull();
  });
  it("refuses to run a flow that is already running", async () => {
    const r = req("r", "u", { preFlow: { flowId: "F", when: "every", onFailure: "stop" } });
    expect(await runPreFlow(r, deps({}).d, { envIds: [], stack: ["F"] })).toMatch(/cannot run itself/);
  });
});

describe("expressions in decisions", () => {
  let qjs: QuickJSWASMModule;
  beforeAll(async () => {
    qjs = await getQuickJS();
  });
  it("decides with JavaScript over the steps so far", async () => {
    const { flow, dec, good } = authFlow();
    (flow.blocks[1] as DecisionBlock).branches = [{ ...newBranch("js"), conditions: [{ ...newCondition(), source: { kind: "expression", code: 'rm.flow.steps.login.json.token === "t-1" && rm.flow.steps.login.headers["x-a"] === "1"' } }], to: good.id }];
    const evalExpression: FlowDeps["evalExpression"] = async (code, steps, prev) => evalFlowExpression(qjs, code, steps, prev, {});
    const yes = deps({ "https://x.test/login": ok("u", 200, { token: "t-1" }, [["X-A", "1"]]) }, { evalExpression });
    expect((await runFlow(flow, yes.d, { envIds: [] })).finalId).toBe(good.id);
    const no = deps({ "https://x.test/login": ok("u", 200, { token: "other" }) }, { evalExpression });
    expect((await runFlow(flow, no.d, { envIds: [] })).finalId).toBe(dec.else);
  });
  it("passes the environments and variables in use to JavaScript decisions", async () => {
    const { flow, dec, good } = authFlow();
    (flow.blocks[1] as DecisionBlock).branches = [{ ...newBranch("js"), conditions: [{ ...newCondition(), source: { kind: "expression", code: 'rm.variables.get("env") === "staging" && rm.env.name === "Staging" && rm.env.get("region") === "eu"' } }], to: good.id }];
    let seen: { envIds: string[]; vars: string[] } | null = null;
    const evalExpression: FlowDeps["evalExpression"] = async (code, steps, prev, scope) => {
      seen = { envIds: scope.envIds, vars: scope.vars.map((v) => v.key) };
      const resolved = Object.fromEntries(scope.vars.map((v) => [v.key, v.value]));
      return evalFlowExpression(qjs, code, steps, prev, resolved, { name: "Staging", variables: { region: "eu" } });
    };
    const r = await runFlow(flow, deps({ "https://x.test/login": ok("u", 200, {}) }, { evalExpression }).d, { envIds: ["staging"] });
    expect(r.finalId).toBe(good.id);
    expect(seen).toEqual({ envIds: ["staging"], vars: ["env"] });
    expect(dec.else).not.toBe(good.id);
  });
  it("reports a broken expression in the trace instead of crashing", async () => {
    const { flow } = authFlow();
    (flow.blocks[1] as DecisionBlock).branches[0].conditions = [{ ...newCondition(), source: { kind: "expression", code: "nope.nope" } }];
    const evalExpression: FlowDeps["evalExpression"] = async (code, steps, prev) => evalFlowExpression(qjs, code, steps, prev, {});
    const r = await runFlow(flow, deps({ "https://x.test/login": ok("u", 200, {}) }, { evalExpression }).d, { envIds: [] });
    const dec = r.trace[1] as Extract<TraceStep, { type: "decision" }>;
    expect(dec.branches[0].conditions[0].error).toMatch(/nope/);
    expect(dec.taken).toBe("else");
  });
});

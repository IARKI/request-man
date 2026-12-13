import { describe, expect, it } from "vitest";
import { canAttachPreFlow, canLinkRequest, flowsContaining, type DepGraph } from "./flowDeps";
import { cloneFlow, newBranch, newDecisionBlock, newFinalBlock, newFlow, newRequestBlock, normalizeFlow, removeBlock, uniqueKey } from "./flowModel";
import { ancestorsOf, hasErrors, reachableFrom, validateFlow } from "./flowValidate";
import type { Flow, RequestBlock } from "./flowTypes";
import type { RequestItem } from "./types";

const req = (id: string, url = "https://x.test"): RequestItem => ({ id, name: id, method: "GET", url, params: [], headers: [], body: { type: "none", content: "", fields: [] }, auth: { type: "none" } });
const ctx = { getRequest: (id: string) => (id === "saved" ? req("saved") : undefined) };

/** start → login → decision(ok → done, else → bad) */
function good(): Flow {
  const f = newFlow("Authorize");
  const login = newRequestBlock("login", { x: 0, y: 0 });
  (login.source as { kind: "inline"; request: RequestItem }).request.url = "https://x.test/login";
  const dec = newDecisionBlock("Result", { x: 0, y: 0 });
  const ok = newFinalBlock("Authorized", "success", { x: 0, y: 0 });
  const bad = newFinalBlock("Rejected", "failure", { x: 0, y: 0 });
  login.next = dec.id;
  dec.branches[0].to = ok.id;
  dec.else = bad.id;
  return { ...f, start: login.id, blocks: [login, dec, ok, bad] };
}
const messages = (f: Flow) => validateFlow(f, ctx).map((i) => i.message);

describe("validateFlow", () => {
  it("accepts a complete flow", () => expect(validateFlow(good(), ctx)).toEqual([]));
  it("rejects an empty flow, a missing start and a missing final", () => {
    expect(messages(newFlow())[0]).toMatch(/empty/);
    const f = good();
    expect(messages({ ...f, start: null }).join()).toMatch(/Start is not connected/);
    expect(messages({ ...f, blocks: f.blocks.filter((b) => b.type !== "final") }).join()).toMatch(/Final block/);
  });
  it("requires every port to be connected", () => {
    const f = good();
    (f.blocks[0] as RequestBlock).next = null;
    expect(messages(f).join()).toMatch(/Done port/);
    const g = good();
    (g.blocks[1] as { else: string | null }).else = null;
    expect(messages(g).join()).toMatch(/connect Else/);
  });
  it("checks keys: valid, reserved and unique", () => {
    const f = good();
    (f.blocks[0] as RequestBlock).key = "bad key";
    expect(messages(f).join()).toMatch(/not a valid name/);
    (f.blocks[0] as RequestBlock).key = "steps";
    expect(messages(f).join()).toMatch(/reserved/);
    const g = good();
    const dup = newRequestBlock("login", { x: 0, y: 0 });
    (dup.source as { kind: "inline"; request: RequestItem }).request.url = "u";
    dup.next = g.blocks[2].id;
    g.blocks.push(dup);
    expect(messages(g).join()).toMatch(/also named "login"/);
  });
  it("flags empty URLs and deleted linked requests", () => {
    const f = good();
    (f.blocks[0] as RequestBlock).source = { kind: "inline", request: req("a", "") };
    expect(messages(f).join()).toMatch(/no URL/);
    (f.blocks[0] as RequestBlock).source = { kind: "linked", requestId: "gone", runOwnPreFlow: false };
    expect(messages(f).join()).toMatch(/was deleted/);
    (f.blocks[0] as RequestBlock).source = { kind: "linked", requestId: "saved", runOwnPreFlow: false };
    expect(validateFlow(f, ctx)).toEqual([]);
  });
  it("detects loops", () => {
    const f = good();
    (f.blocks[2] as unknown as RequestBlock);
    const again = newRequestBlock("again", { x: 0, y: 0 });
    (again.source as { kind: "inline"; request: RequestItem }).request.url = "u";
    again.next = f.blocks[1].id; // back to the decision
    (f.blocks[1] as { branches: { to: string | null }[] }).branches[0].to = again.id;
    f.blocks.push(again);
    expect(messages(f).join()).toMatch(/loops back/);
  });
  it("warns about unreachable blocks", () => {
    const f = good();
    f.blocks.push(newFinalBlock("Orphan", "failure", { x: 0, y: 0 }));
    const issues = validateFlow(f, ctx);
    expect(hasErrors(issues)).toBe(false);
    expect(issues.map((i) => i.message).join()).toMatch(/Orphan is not connected/);
  });
  it("checks references to steps", () => {
    const f = good();
    const ok = f.blocks[2] as unknown as { message: string };
    ok.message = "Hi {{steps.nobody.body.name}}";
    expect(messages(f).join()).toMatch(/no request block is named "nobody"/);
    ok.message = "Hi {{steps.login.body.name}}";
    expect(validateFlow(f, ctx)).toEqual([]);
  });
  it("rejects a bad regular expression", () => {
    const f = good();
    const d = f.blocks[1] as unknown as { branches: { conditions: { op: string; value: string }[] }[] };
    d.branches[0].conditions[0] = { ...d.branches[0].conditions[0], op: "matches", value: "(" } as never;
    expect(messages(f).join()).toMatch(/not a valid pattern/);
  });
  it("warns when a decision has no request before it", () => {
    const f = newFlow();
    const dec = newDecisionBlock("D", { x: 0, y: 0 });
    const fin = newFinalBlock("F", "success", { x: 0, y: 0 });
    dec.branches[0].to = fin.id;
    dec.else = fin.id;
    const issues = validateFlow({ ...f, start: dec.id, blocks: [dec, fin] }, ctx);
    expect(issues.map((i) => i.message).join()).toMatch(/no request runs before it/);
  });
});

describe("graph helpers", () => {
  it("reachability and ancestors", () => {
    const f = good();
    const [login, dec, ok] = f.blocks;
    expect(reachableFrom(f, f.start).size).toBe(4);
    expect([...ancestorsOf(f, ok.id)].sort()).toEqual([login.id, dec.id].sort());
    expect(ancestorsOf(f, login.id).size).toBe(0);
  });
  it("removeBlock cuts every connection to the block", () => {
    const f = good();
    const out = removeBlock(f, f.blocks[1].id);
    expect(out.blocks).toHaveLength(3);
    expect((out.blocks[0] as RequestBlock).next).toBeNull();
    expect(removeBlock(f, f.blocks[0].id).start).toBeNull();
  });
  it("uniqueKey avoids clashes and fixes odd characters", () => {
    const f = good();
    expect(uniqueKey(f, "login")).toBe("login2");
    expect(uniqueKey(f, "get user!")).toBe("get_user_");
    expect(uniqueKey(f, "1st")).toBe("_1st");
  });
  it("normalizeFlow drops connections to missing blocks and fills in defaults", () => {
    const f = good();
    (f.blocks[0] as RequestBlock).next = "ghost";
    const n = normalizeFlow({ ...f, start: "ghost" });
    expect((n.blocks[0] as RequestBlock).next).toBeNull();
    expect(n.start).toBeNull();
    const old = normalizeFlow({ id: "x", name: "x", start: null, blocks: [{ id: "f", type: "final", name: "F", outcome: "success" } as never] });
    expect(old.blocks[0]).toMatchObject({ outputs: [], useInSession: true, saveToEnv: false, message: "" });
    expect(newBranch().conditions).toHaveLength(1);
  });
});

describe("request and flow dependencies", () => {
  const linkedFlow = (id: string, requestIds: string[]): Flow => {
    const f = { ...newFlow(id), id };
    f.blocks = requestIds.map((rid) => ({ ...newRequestBlock(`k${rid}`, { x: 0, y: 0 }), source: { kind: "linked" as const, requestId: rid, runOwnPreFlow: false } }));
    return f;
  };
  const graph = (flows: Flow[], pre: Record<string, string>): DepGraph => ({ flows, preFlowOf: (r) => pre[r] });

  it("a request cannot use a flow that contains it", () => {
    const g = graph([linkedFlow("F", ["A"])], {});
    const r = canAttachPreFlow(g, "A", "F");
    expect(r.ok).toBe(false);
    expect(canAttachPreFlow(g, "B", "F").ok).toBe(true);
  });
  it("and cannot be added to a flow it uses", () => {
    const g = graph([linkedFlow("F", [])], { A: "F" });
    expect(canLinkRequest(g, "F", "A").ok).toBe(false);
    expect(canLinkRequest(g, "F", "B").ok).toBe(true);
  });
  it("sees loops through other flows", () => {
    // A uses F1. F1 contains B. B uses F2. F2 contains A  →  A cannot be added to F2.
    const g = graph([linkedFlow("F1", ["B"]), linkedFlow("F2", [])], { A: "F1", B: "F2" });
    expect(canLinkRequest(g, "F2", "A").ok).toBe(false);
    // Attaching F2 to A would also close the loop if F2 contained A.
    const g2 = graph([linkedFlow("F1", ["B"]), linkedFlow("F2", ["A"])], { B: "F2" });
    expect(canAttachPreFlow(g2, "A", "F1").ok).toBe(false);
  });
  it("finds the flows that contain a request, for delete warnings", () => {
    expect(flowsContaining([linkedFlow("F1", ["A", "B"]), linkedFlow("F2", ["C"])], "B").map((f) => f.id)).toEqual(["F1"]);
  });
});

describe("cloneFlow", () => {
  it("gives everything new ids and keeps the connections", () => {
    const f = good();
    const c = cloneFlow(f);
    expect(c.id).not.toBe(f.id);
    expect(c.name).toBe("Authorize copy");
    const oldIds = new Set([...f.blocks.map((b) => b.id), f.id]);
    expect(c.blocks.every((b) => !oldIds.has(b.id))).toBe(true);
    expect(c.start).toBe(c.blocks[0].id);
    expect((c.blocks[0] as RequestBlock).next).toBe(c.blocks[1].id);
    expect(validateFlow(c, ctx)).toEqual([]);
    // editing the copy leaves the original alone
    (c.blocks[0] as RequestBlock).key = "changed";
    expect((f.blocks[0] as RequestBlock).key).toBe("login");
  });
});

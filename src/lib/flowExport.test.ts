import { describe, expect, it } from "vitest";
import { flowClosure, fromFlowBundle, isFlowBundle, toFlowBundle } from "./flowExport";
import { newDecisionBlock, newFinalBlock, newFlow, newRequestBlock } from "./flowModel";
import type { Flow, RequestBlock } from "./flowTypes";
import { parseImport } from "./importExport";
import type { RequestItem } from "./types";
import { validateFlow } from "./flowValidate";

const req = (id: string, url: string, extra: Partial<RequestItem> = {}): RequestItem => ({ id, name: id, method: "GET", url, params: [], headers: [], body: { type: "none", content: "", fields: [] }, auth: { type: "none" }, ...extra });

/** Flow A links request "r1"; r1 runs flow B first; B links "r2". */
function setup() {
  const mk = (id: string, name: string, rid: string): Flow => {
    const b = { ...newRequestBlock("step", { x: 0, y: 0 }), source: { kind: "linked" as const, requestId: rid, runOwnPreFlow: false } };
    const d = newDecisionBlock("D", { x: 0, y: 0 });
    const ok = newFinalBlock("Ok", "success", { x: 0, y: 0 });
    b.next = d.id;
    d.branches[0].to = ok.id;
    d.else = ok.id;
    return { ...newFlow(name), id, start: b.id, blocks: [b, d, ok] };
  };
  const reqs: Record<string, RequestItem> = {
    r1: req("r1", "https://x.test/1", { preFlow: { flowId: "B", when: "session", onFailure: "continue" }, preScript: "rm.log(1)" }),
    r2: req("r2", "https://x.test/2"),
    unrelated: req("unrelated", "https://x.test/u"),
  };
  return { flows: [mk("A", "Flow A", "r1"), mk("B", "Flow B", "r2"), mk("C", "Other", "unrelated")], get: (id: string) => reqs[id] };
}

describe("flow export", () => {
  it("includes the requests a flow uses and the flows they run first, but nothing else", () => {
    const { flows, get } = setup();
    const c = flowClosure(["A"], flows, get);
    expect(c.flows.map((f) => f.id).sort()).toEqual(["A", "B"]);
    expect(c.requests.map((r) => r.id).sort()).toEqual(["r1", "r2"]);
  });

  it("round-trips through JSON with fresh ids and intact connections", () => {
    const { flows, get } = setup();
    const text = JSON.stringify(toFlowBundle("Flow A", ["A"], flows, get));
    expect(isFlowBundle(JSON.parse(text))).toBe(true);
    const out = fromFlowBundle(JSON.parse(text));
    expect(out.flows).toHaveLength(2);
    expect(out.folder.requests.map((r) => r.url).sort()).toEqual(["https://x.test/1", "https://x.test/2"]);
    const ids = new Set(["A", "B", "r1", "r2"]);
    expect(out.flows.some((f) => ids.has(f.id))).toBe(false);
    expect(out.folder.requests.some((r) => ids.has(r.id))).toBe(false);

    const a = out.flows.find((f) => f.name === "Flow A")!;
    const b = out.flows.find((f) => f.name === "Flow B")!;
    const r1 = out.folder.requests.find((r) => r.url.endsWith("/1"))!;
    const r2 = out.folder.requests.find((r) => r.url.endsWith("/2"))!;
    expect((a.blocks[0] as RequestBlock).source).toMatchObject({ kind: "linked", requestId: r1.id });
    expect((b.blocks[0] as RequestBlock).source).toMatchObject({ kind: "linked", requestId: r2.id });
    expect(r1.preFlow).toEqual({ flowId: b.id, when: "session", onFailure: "continue" });
    expect(r1.preScript).toBe("rm.log(1)");
    for (const f of out.flows) expect(validateFlow(f, { getRequest: (id) => out.folder.requests.find((r) => r.id === id) })).toEqual([]);
  });

  it("is recognised by the import dialog's parser", () => {
    const { flows, get } = setup();
    const parsed = parseImport(JSON.stringify(toFlowBundle("x", ["C"], flows, get)));
    expect(parsed.kind).toBe("flows");
    if (parsed.kind === "flows") expect(parsed.flows).toHaveLength(1);
  });

  it("rejects other files", () => {
    expect(() => fromFlowBundle({ info: { schema: "x" } })).toThrow(/not a RequestMan flow/);
  });

  it("drops a request's pre-flow when that flow is not in the file", () => {
    const { flows, get } = setup();
    const bundle = toFlowBundle("x", ["A"], flows, get) as { flows: Flow[] };
    bundle.flows = bundle.flows.filter((f) => f.id === "A");
    const out = fromFlowBundle(JSON.parse(JSON.stringify(bundle)));
    expect(out.folder.requests.find((r) => r.url.endsWith("/1"))!.preFlow).toBeUndefined();
  });
});

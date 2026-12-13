import { cloneFlow, normalizeFlow } from "./flowModel";
import type { Flow } from "./flowTypes";
import { requestsInFlow } from "./flowDeps";
import { rmItem, rmRequest } from "./importExport";
import { newFolder } from "./tree";
import type { Folder, PreFlow, RequestItem } from "./types";

type PM = Record<string, unknown>;
export const FLOW_SCHEMA = "https://requestman.app/schema/flow/v1.json";

/**
 * Flows to export, plus everything they need to work somewhere else: the saved requests their blocks
 * point at, and the flows those requests run first (and so on).
 */
export function flowClosure(rootIds: string[], flows: Flow[], getRequest: (id: string) => RequestItem | undefined): { flows: Flow[]; requests: RequestItem[] } {
  const outFlows = new Map<string, Flow>();
  const outReqs = new Map<string, RequestItem>();
  const stack = [...rootIds];
  while (stack.length) {
    const fid = stack.pop()!;
    const f = flows.find((x) => x.id === fid);
    if (!f || outFlows.has(fid)) continue;
    outFlows.set(fid, f);
    for (const rid of requestsInFlow(f)) {
      const r = getRequest(rid);
      if (!r || outReqs.has(rid)) continue;
      outReqs.set(rid, r);
      if (r.preFlow) stack.push(r.preFlow.flowId);
    }
  }
  return { flows: [...outFlows.values()], requests: [...outReqs.values()] };
}

export function toFlowBundle(name: string, rootIds: string[], flows: Flow[], getRequest: (id: string) => RequestItem | undefined): PM {
  const c = flowClosure(rootIds, flows, getRequest);
  return {
    info: { name, schema: FLOW_SCHEMA, version: 1 },
    flows: c.flows,
    // Requests keep their ids so the blocks that point at them can be reconnected on import.
    requests: c.requests.map((r) => ({ ...rmItem(r), id: r.id, ...(r.preFlow ? { preFlow: r.preFlow } : {}) })),
  };
}

export const isFlowBundle = (json: unknown): boolean => {
  const j = json as PM;
  return String((j?.info as PM | undefined)?.schema ?? "").includes("/flow/") && Array.isArray(j.flows);
};

/** Read a bundle into fresh flows and a folder holding the requests, with every id new and every reference remapped. */
export function fromFlowBundle(json: unknown): { flows: Flow[]; folder: Folder } {
  if (!isFlowBundle(json)) throw new Error("This is not a RequestMan flow file.");
  const j = json as PM;
  const name = String((j.info as PM).name ?? "") || "Imported flows";
  const folder = newFolder(`${name} (requests)`);

  const reqMap = new Map<string, string>();
  const imported: { req: RequestItem; pre?: PreFlow }[] = [];
  for (const item of (Array.isArray(j.requests) ? j.requests : []) as PM[]) {
    const req = rmRequest(item);
    if (typeof item.id === "string") reqMap.set(item.id, req.id);
    imported.push({ req, pre: item.preFlow as PreFlow | undefined });
    folder.requests.push(req);
  }

  const flowMap = new Map<string, string>();
  const flows = (j.flows as Flow[]).map((f) => {
    const c = cloneFlow(normalizeFlow(f), f.name);
    flowMap.set(f.id, c.id);
    return c;
  });
  for (const f of flows)
    for (const b of f.blocks) if (b.type === "request" && b.source.kind === "linked") b.source = { ...b.source, requestId: reqMap.get(b.source.requestId) ?? "" };
  for (const { req, pre } of imported) {
    const to = pre ? flowMap.get(pre.flowId) : undefined;
    if (pre && to) req.preFlow = { ...pre, flowId: to };
  }
  return { flows, folder };
}

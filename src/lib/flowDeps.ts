import type { Flow } from "./flowTypes";
import type { RequestItem } from "./types";

/**
 * Which flows a request uses, and which saved requests a flow contains, form a graph. A request may not
 * use a flow that contains it, directly or through other flows, so both directions are checked here.
 */
export interface DepGraph {
  flows: Flow[];
  /** Pre-flow of each saved request, by request id. */
  preFlowOf: (requestId: string) => string | undefined;
}

/** Saved request ids that a flow runs through linked blocks. */
export const requestsInFlow = (f: Flow): string[] => f.blocks.flatMap((b) => (b.type === "request" && b.source.kind === "linked" ? [b.source.requestId] : []));

/** Flows that contain a saved request. */
export const flowsContaining = (flows: Flow[], requestId: string): Flow[] => flows.filter((f) => requestsInFlow(f).includes(requestId));

/** Saved requests that run a flow before sending. */
export const requestsUsingFlow = (requests: RequestItem[], flowId: string): RequestItem[] => requests.filter((r) => r.preFlow?.flowId === flowId);

/** Is there a chain request → flow → request → … from `from` (a request) that reaches `to` (a flow or request)? */
function reaches(g: DepGraph, fromRequest: string | null, fromFlow: string | null, target: { request?: string; flow?: string }): boolean {
  const seenReq = new Set<string>();
  const seenFlow = new Set<string>();
  const stack: { r?: string; f?: string }[] = [{ r: fromRequest ?? undefined, f: fromFlow ?? undefined }];
  while (stack.length) {
    const { r, f } = stack.pop()!;
    if (r !== undefined) {
      if (target.request === r) return true;
      if (seenReq.has(r)) continue;
      seenReq.add(r);
      const pf = g.preFlowOf(r);
      if (pf) stack.push({ f: pf });
    }
    if (f !== undefined) {
      if (target.flow === f) return true;
      if (seenFlow.has(f)) continue;
      seenFlow.add(f);
      const flow = g.flows.find((x) => x.id === f);
      if (flow) for (const rid of requestsInFlow(flow)) stack.push({ r: rid });
    }
  }
  return false;
}

/** Can `requestId` run `flowId` before it is sent? Not if that flow, or one it leads to, contains the request. */
export function canAttachPreFlow(g: DepGraph, requestId: string, flowId: string): { ok: true } | { ok: false; reason: string } {
  const direct = g.flows.find((f) => f.id === flowId);
  if (direct && requestsInFlow(direct).includes(requestId)) return { ok: false, reason: `“${direct.name}” already contains this request, so it can’t run before it.` };
  if (reaches(g, null, flowId, { request: requestId })) return { ok: false, reason: "That flow leads back to this request through other flows." };
  return { ok: true };
}

/** Can the saved request be added to the flow as a linked block? Not if it uses this flow, directly or indirectly. */
export function canLinkRequest(g: DepGraph, flowId: string, requestId: string): { ok: true } | { ok: false; reason: string } {
  if (g.preFlowOf(requestId) === flowId) return { ok: false, reason: "This request runs this flow before it is sent, so it can’t be part of it." };
  if (reaches(g, requestId, null, { flow: flowId })) return { ok: false, reason: "This request leads back to this flow through other flows." };
  return { ok: true };
}

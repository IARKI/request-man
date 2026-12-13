import { useMemo } from "react";
import { canAttachPreFlow, requestsInFlow } from "../lib/flowDeps";
import { hasErrors, validateFlow } from "../lib/flowValidate";
import type { PreFlow } from "../lib/types";
import { findRequest } from "../lib/tree";
import { useCollectionStore } from "../store/collectionStore";
import { useFlowStore } from "../store/flowStore";
import { useFlowUi } from "../store/flowUiStore";
import { useActiveTab, useRequestStore } from "../store/requestStore";
import { allRequests } from "./FlowsPanel";

const input = "h-9 w-full max-w-sm rounded-lg border border-line bg-bg px-2.5 text-xs outline-none focus:border-accent";

function Choice<T extends string>({ name, value, options, onChange }: { name: string; value: T; options: { id: T; label: string; hint: string }[]; onChange: (v: T) => void }) {
  return (
    <div role="radiogroup" aria-label={name} className="flex flex-col gap-1.5">
      {options.map((o) => (
        <label key={o.id} className="flex items-start gap-2">
          <input type="radio" name={name} checked={value === o.id} onChange={() => onChange(o.id)} className="mt-0.5 accent-[#a78bfa]" />
          <span>
            {o.label}
            <span className="block text-[11px] text-muted">{o.hint}</span>
          </span>
        </label>
      ))}
    </div>
  );
}

/** Pick a flow to run before this request is sent, for example to sign in. */
export default function RequestFlowTab() {
  const { draft } = useActiveTab();
  const patch = useRequestStore((s) => s.patch);
  const flows = useFlowStore((s) => s.flows);
  const collections = useCollectionStore((s) => s.collections);
  const openFlow = useFlowUi((s) => s.openFlow);
  const pf = draft.preFlow;
  const graph = useMemo(() => {
    const saved = allRequests(collections).map((r) => r.request);
    return { flows, preFlowOf: (id: string) => (id === draft.id ? pf?.flowId : saved.find((r) => r.id === id)?.preFlow?.flowId) };
  }, [flows, collections, draft.id, pf?.flowId]);
  const chosen = flows.find((f) => f.id === pf?.flowId);
  const issues = useMemo(() => (chosen ? validateFlow(chosen, { getRequest: (id) => findRequest(collections, id)?.request }) : []), [chosen, collections]);
  const set = (p: Partial<PreFlow>) => pf && patch({ preFlow: { ...pf, ...p } });

  return (
    <div className="flex max-w-2xl flex-col gap-5">
      <p className="text-muted">Run a flow before this request is sent, for example one that signs in and leaves a token in a variable. Flows are built in the Flows tab of the sidebar.</p>

      <label className="flex flex-col gap-1.5">
        <span className="text-[11px] tracking-wide text-muted uppercase">Flow to run first</span>
        <select
          aria-label="Flow to run first"
          value={pf?.flowId ?? ""}
          onChange={(e) => patch({ preFlow: e.target.value ? { flowId: e.target.value, when: pf?.when ?? "every", variable: pf?.variable, onFailure: pf?.onFailure ?? "stop" } : undefined })}
          className={input}
        >
          <option value="">None</option>
          {flows.map((f) => {
            const ok = canAttachPreFlow(graph, draft.id, f.id);
            return (
              <option key={f.id} value={f.id} disabled={!ok.ok}>
                {f.name}
                {!ok.ok ? " (contains this request)" : ""}
              </option>
            );
          })}
        </select>
        {flows.length === 0 && <span className="text-[11px] text-muted">There are no flows yet. Create one under Flows in the sidebar.</span>}
        {flows.some((f) => !canAttachPreFlow(graph, draft.id, f.id).ok) && <span className="text-[11px] text-muted">A request can’t run a flow that contains it, directly or through other flows.</span>}
      </label>

      {pf && (
        <>
          {!chosen && <p className="text-danger">This flow was deleted. Choose another, or pick None.</p>}
          {chosen && (
            <div className="flex flex-wrap items-center gap-3 rounded-lg border border-raised bg-panel/50 px-3 py-2">
              <span className="font-medium">{chosen.name}</span>
              <span className="text-muted">{chosen.blocks.length} blocks</span>
              {hasErrors(issues) ? <span className="text-danger">Has errors, it will not run until they are fixed</span> : issues.length ? <span className="text-warn">{issues.length} warning{issues.length > 1 ? "s" : ""}</span> : <span className="text-ok">Ready</span>}
              {requestsInFlow(chosen).length > 0 && <span className="text-muted">uses {requestsInFlow(chosen).length} saved request{requestsInFlow(chosen).length > 1 ? "s" : ""}</span>}
              <button onClick={() => openFlow(chosen.id)} className="ml-auto h-7 rounded-md px-2.5 text-accent hover:bg-raised">
                Open flow
              </button>
            </div>
          )}

          <div className="flex flex-col gap-2">
            <span className="text-[11px] tracking-wide text-muted uppercase">Run it</span>
            <Choice
              name="When to run"
              value={pf.when}
              onChange={(when) => set({ when })}
              options={[
                { id: "every", label: "Every time I send", hint: "Always runs first." },
                { id: "session", label: "Once, on the first send after the app starts", hint: "Later sends reuse what the flow set, such as a token." },
                { id: "missing", label: "Only when a variable has no value", hint: "Runs while the variable is empty, so it signs in again once the token is gone." },
              ]}
            />
            {pf.when === "missing" && (
              <input aria-label="Variable to check" placeholder="token" value={pf.variable ?? ""} onChange={(e) => set({ variable: e.target.value })} className={`${input} ml-6 max-w-48 font-mono`} />
            )}
          </div>

          <div className="flex flex-col gap-2">
            <span className="text-[11px] tracking-wide text-muted uppercase">If the flow fails</span>
            <Choice
              name="On failure"
              value={pf.onFailure}
              onChange={(onFailure) => set({ onFailure })}
              options={[
                { id: "stop", label: "Don’t send the request", hint: "Shows why the flow failed." },
                { id: "continue", label: "Send the request anyway", hint: "The failure is noted in the Console tab." },
              ]}
            />
          </div>
        </>
      )}
    </div>
  );
}

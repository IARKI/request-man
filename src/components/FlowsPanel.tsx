import { useState } from "react";
import { requestsUsingFlow } from "../lib/flowDeps";
import { validateFlow, hasErrors } from "../lib/flowValidate";
import { findRequest } from "../lib/tree";
import type { RequestItem } from "../lib/types";
import { useCollectionStore } from "../store/collectionStore";
import { useFlowStore } from "../store/flowStore";
import { useFlowUi } from "../store/flowUiStore";
import ConfirmDialog from "./ConfirmDialog";
import FlowDocs from "./flow/FlowDocs";
import Icon from "./Icon";

/** Every saved request, flattened. */
export function allRequests(folders: ReturnType<typeof useCollectionStore.getState>["collections"]): { request: RequestItem; path: string }[] {
  const out: { request: RequestItem; path: string }[] = [];
  const walk = (fs: typeof folders, trail: string[]) =>
    fs.forEach((f) => {
      const here = [...trail, f.name];
      f.requests.forEach((r) => out.push({ request: r, path: here.join(" / ") }));
      walk(f.folders, here);
    });
  walk(folders, []);
  return out;
}

export default function FlowsPanel({ query }: { query: string }) {
  const { flows, add, rename, duplicate, remove } = useFlowStore();
  const collections = useCollectionStore((s) => s.collections);
  const { openFlowId, openFlow } = useFlowUi();
  const [renaming, setRenaming] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<string | null>(null);
  const [docs, setDocs] = useState(false);
  const q = query.trim().toLowerCase();
  const shown = flows.filter((f) => !q || f.name.toLowerCase().includes(q));
  const doomed = flows.find((f) => f.id === confirm);
  const requests = allRequests(collections);
  const getRequest = (id: string) => findRequest(collections, id)?.request;
  const btn = "flex h-6 w-6 items-center justify-center rounded text-muted hover:bg-raised hover:text-fg";

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex items-center justify-between px-3 pb-1 text-[11px] tracking-wide text-muted uppercase">
        Flows
        <span className="flex gap-0.5">
        <button aria-label="Flow documentation" title="Flow documentation" className={btn} onClick={() => setDocs(true)}>
          <Icon name="book" />
        </button>
        <button
          aria-label="New flow"
          title="New flow"
          className={btn}
          onClick={() => {
            const id = add(`Flow ${flows.length + 1}`);
            openFlow(id);
            setRenaming(id);
          }}
        >
          <Icon name="plus" />
        </button>
        </span>
      </div>
      <nav aria-label="Flows" className="min-h-0 flex-1 overflow-y-auto px-2 pb-3">
        {flows.length === 0 && (
          <div className="px-2 py-3 text-muted">
            No flows yet. A flow chains requests and decides what to do next from each response, for example to sign in before another request.
          </div>
        )}
        {flows.length > 0 && shown.length === 0 && <div className="px-2 py-3 text-muted">No matches for “{query.trim()}”.</div>}
        {shown.map((f) => {
          const issues = validateFlow(f, { getRequest });
          const users = requestsUsingFlow(requests.map((r) => r.request), f.id).length;
          const on = f.id === openFlowId;
          return (
            <div key={f.id} className={`group flex items-center gap-1 rounded-lg pr-1 ${on ? "bg-raised" : "hover:bg-raised/60"}`}>
              {renaming === f.id ? (
                <input
                  autoFocus
                  aria-label="Flow name"
                  defaultValue={f.name}
                  onFocus={(e) => e.currentTarget.select()}
                  onBlur={(e) => {
                    rename(f.id, e.currentTarget.value.trim() || f.name);
                    setRenaming(null);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") e.currentTarget.blur();
                    if (e.key === "Escape") setRenaming(null);
                  }}
                  className="m-1 h-7 min-w-0 flex-1 rounded border border-accent bg-bg px-2 text-xs outline-none"
                />
              ) : (
                <button onClick={() => openFlow(f.id)} onDoubleClick={() => setRenaming(f.id)} className="flex min-w-0 flex-1 items-center gap-2 px-2 py-1.5 text-left">
                  <span aria-hidden className={`h-2 w-2 shrink-0 rounded-full ${hasErrors(issues) ? "bg-danger" : issues.length ? "bg-warn" : "bg-ok"}`} title={hasErrors(issues) ? "Has errors" : issues.length ? "Has warnings" : "Ready to run"} />
                  <span className="truncate">{f.name}</span>
                  {users > 0 && <span className="ml-auto shrink-0 text-[10px] text-muted">{users} used</span>}
                </button>
              )}
              <span className="hidden gap-0.5 group-focus-within:flex group-hover:flex">
                <button aria-label={`Rename ${f.name}`} title="Rename" className={btn} onClick={() => setRenaming(f.id)}>
                  <Icon name="pencil" />
                </button>
                <button
                  aria-label={`Duplicate ${f.name}`}
                  title="Duplicate"
                  className={btn}
                  onClick={() => {
                    const id = duplicate(f.id);
                    if (id) openFlow(id);
                  }}
                >
                  <Icon name="copy" />
                </button>
                <button aria-label={`Delete ${f.name}`} title="Delete" className={btn} onClick={() => setConfirm(f.id)}>
                  <Icon name="trash" />
                </button>
              </span>
            </div>
          );
        })}
      </nav>
      {docs && <FlowDocs onClose={() => setDocs(false)} />}
      {doomed && (
        <ConfirmDialog
          title={`Delete “${doomed.name}”?`}
          description="The flow and its blocks are removed. This cannot be undone."
          itemsLabel="Requests that run it first"
          items={requestsUsingFlow(requests.map((r) => r.request), doomed.id).map((r) => ({ name: r.name, color: "#a78bfa", detail: "will no longer run a flow first" }))}
          warnings={[]}
          confirmLabel="Delete flow"
          onConfirm={() => {
            // Requests that used this flow stop running it.
            const col = useCollectionStore.getState();
            requests.filter((r) => r.request.preFlow?.flowId === doomed.id).forEach((r) => col.updateRequest({ ...r.request, preFlow: undefined }));
            if (useFlowUi.getState().openFlowId === doomed.id) openFlow(null);
            remove(doomed.id);
            setConfirm(null);
          }}
          onCancel={() => setConfirm(null)}
        />
      )}
    </div>
  );
}

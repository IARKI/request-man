import { useMemo, useState } from "react";
import type { RequestItem } from "../../lib/types";
import { useCollectionStore } from "../../store/collectionStore";
import Dialog from "../Dialog";
import { allRequests } from "../FlowsPanel";
import { METHOD_TEXT, shortMethod } from "../Sidebar";

/** Pick one of the saved requests, searching across every collection. `blocked` says why a request can't be chosen. */
export default function RequestPickerDialog({ title = "Choose a request", currentId, blocked, onPick, onClose }: { title?: string; currentId?: string; blocked: (r: RequestItem) => string | null; onPick: (r: RequestItem) => void; onClose: () => void }) {
  const collections = useCollectionStore((s) => s.collections);
  const [q, setQ] = useState("");
  const groups = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const map = new Map<string, RequestItem[]>();
    for (const { request, path } of allRequests(collections)) {
      if (needle && !`${request.name} ${request.method} ${request.url} ${path}`.toLowerCase().includes(needle)) continue;
      map.set(path, [...(map.get(path) ?? []), request]);
    }
    return [...map.entries()];
  }, [collections, q]);
  const total = allRequests(collections).length;

  return (
    <Dialog label={title} onClose={onClose} width={520}>
      <div className="flex flex-col gap-3 p-5">
        <h2 className="text-base font-semibold">{title}</h2>
        <input type="search" aria-label="Search requests" placeholder="Search by name, URL or collection" value={q} onChange={(e) => setQ(e.target.value)} className="h-9 w-full rounded-lg border border-line bg-bg px-3 text-xs outline-none placeholder:text-muted focus:border-accent" />
        <div className="max-h-[50vh] overflow-y-auto rounded-lg border border-raised">
          {total === 0 && <p className="p-4 text-muted">There are no requests yet. Save a request in a collection first, then add it here.</p>}
          {total > 0 && groups.length === 0 && <p className="p-4 text-muted">No requests match “{q.trim()}”.</p>}
          {groups.map(([path, reqs]) => (
            <section key={path} aria-label={path}>
              <h3 className="sticky top-0 border-b border-raised bg-panel px-3 py-1.5 text-[11px] font-semibold tracking-wide text-muted uppercase">{path}</h3>
              {reqs.map((r) => {
                const why = blocked(r);
                return (
                  <button key={r.id} disabled={!!why} onClick={() => onPick(r)} className={`flex w-full items-center gap-2 border-b border-raised px-3 py-2 text-left last:border-b-0 enabled:hover:bg-raised disabled:opacity-50 ${r.id === currentId ? "bg-accent/10" : ""}`}>
                    <span className={`w-[34px] shrink-0 font-mono text-[10px] font-semibold ${METHOD_TEXT[r.method] ?? ""}`}>{shortMethod(r.method)}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate">{r.name}</span>
                      <span className="block truncate font-mono text-[11px] text-muted">{why ?? (r.url || "(no URL)")}</span>
                    </span>
                    {r.id === currentId && <span className="text-[11px] text-accent">current</span>}
                  </button>
                );
              })}
            </section>
          ))}
        </div>
        <button onClick={onClose} className="h-9 self-end rounded-lg border border-line px-4 text-xs hover:bg-raised">
          Cancel
        </button>
      </div>
    </Dialog>
  );
}

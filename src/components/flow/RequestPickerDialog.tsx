import { useMemo, useState } from "react";
import type { Folder, RequestItem } from "../../lib/types";
import { useCollectionStore } from "../../store/collectionStore";
import Dialog from "../Dialog";
import Icon from "../Icon";
import { METHOD_TEXT, shortMethod } from "../Sidebar";

const matches = (r: RequestItem, needle: string) => !needle || `${r.name} ${r.method} ${r.url}`.toLowerCase().includes(needle);

/** The folder with only the requests that match, or null if nothing in it does. A folder whose own name matches keeps everything. */
function prune(f: Folder, needle: string): Folder | null {
  if (!needle || f.name.toLowerCase().includes(needle)) return f;
  const folders = f.folders.map((x) => prune(x, needle)).filter((x): x is Folder => !!x);
  const requests = f.requests.filter((r) => matches(r, needle));
  return folders.length || requests.length ? { ...f, folders, requests } : null;
}

const count = (f: Folder): number => f.requests.length + f.folders.reduce((n, x) => n + count(x), 0);

/** Pick one of the saved requests from the same folder tree as the Collections tab. `blocked` says why a request can't be chosen. */
export default function RequestPickerDialog({ title = "Choose a request", currentId, blocked, onPick, onClose }: { title?: string; currentId?: string; blocked: (r: RequestItem) => string | null; onPick: (r: RequestItem) => void; onClose: () => void }) {
  const collections = useCollectionStore((s) => s.collections);
  const [q, setQ] = useState("");
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const needle = q.trim().toLowerCase();
  const searching = needle !== "";
  const tree = useMemo(() => collections.map((f) => prune(f, needle)).filter((f): f is Folder => !!f), [collections, needle]);
  const total = collections.reduce((n, f) => n + count(f), 0);
  const toggle = (id: string) =>
    setCollapsed((c) => {
      const n = new Set(c);
      if (!n.delete(id)) n.add(id);
      return n;
    });

  const renderFolder = (f: Folder, depth: number): React.ReactNode => {
    const open = searching || !collapsed.has(f.id);
    return (
      <div key={f.id}>
        <button aria-expanded={open} onClick={() => toggle(f.id)} style={{ paddingLeft: 8 + depth * 16 }} className="flex w-full items-center gap-1.5 py-1.5 pr-2 text-left hover:bg-raised">
          <span className={`flex h-4 w-4 items-center justify-center text-muted transition-transform ${open ? "rotate-90" : ""}`}>
            <Icon name="chevron" size={12} />
          </span>
          <span className="text-muted">
            <Icon name="folder" />
          </span>
          <span className="min-w-0 flex-1 truncate font-medium">{f.name}</span>
          <span className="text-[11px] text-muted">{count(f)}</span>
        </button>
        {open && (
          <div>
            {f.folders.map((x) => renderFolder(x, depth + 1))}
            {f.requests.map((r) => {
              const why = blocked(r);
              return (
                <button key={r.id} disabled={!!why} onClick={() => onPick(r)} style={{ paddingLeft: 8 + (depth + 1) * 16 + 20 }} className={`flex w-full items-center gap-2 py-1.5 pr-2 text-left enabled:hover:bg-raised disabled:opacity-50 ${r.id === currentId ? "bg-accent/10" : ""}`}>
                  <span className={`w-[34px] shrink-0 font-mono text-[10px] font-semibold ${METHOD_TEXT[r.method] ?? ""}`}>{shortMethod(r.method)}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate">{r.name}</span>
                    {why && <span className="block truncate text-[11px] text-muted">{why}</span>}
                  </span>
                  {r.id === currentId && <span className="text-[11px] text-accent">current</span>}
                </button>
              );
            })}
          </div>
        )}
      </div>
    );
  };

  return (
    <Dialog label={title} onClose={onClose} width={520}>
      <div className="flex flex-col gap-3 p-5">
        <h2 className="text-base font-semibold">{title}</h2>
        <input type="search" aria-label="Search requests" placeholder="Search requests and folders" value={q} onChange={(e) => setQ(e.target.value)} className="h-9 w-full rounded-lg border border-line bg-bg px-3 text-xs outline-none placeholder:text-muted focus:border-accent" />
        <div role="tree" aria-label="Collections" className="max-h-[50vh] overflow-y-auto rounded-lg border border-raised py-1">
          {total === 0 && <p className="p-4 text-muted">There are no requests yet. Save a request in a collection first, then add it here.</p>}
          {total > 0 && tree.length === 0 && <p className="p-4 text-muted">No requests match “{q.trim()}”.</p>}
          {tree.map((f) => renderFolder(f, 0))}
        </div>
        <button onClick={onClose} className="h-9 self-end rounded-lg border border-line px-4 text-xs hover:bg-raised">
          Cancel
        </button>
      </div>
    </Dialog>
  );
}

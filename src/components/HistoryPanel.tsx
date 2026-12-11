import { useState } from "react";
import { filterHistory } from "../lib/search";
import { formatBytes, groupByDay, timeLabel } from "../lib/format";
import { useHistoryStore } from "../store/historyStore";
import { useRequestStore } from "../store/requestStore";
import ConfirmDialog from "./ConfirmDialog";
import Icon from "./Icon";
import { METHOD_TEXT, shortMethod } from "./Sidebar";

export default function HistoryPanel({ query = "" }: { query?: string }) {
  const { entries: all, remove, clear } = useHistoryStore();
  const entries = filterHistory(all, query);
  const openCopy = useRequestStore((s) => s.openCopy);
  const [confirm, setConfirm] = useState(false);

  if (all.length === 0) {
    return <div className="px-4 py-3 leading-relaxed text-muted">Requests you send appear here, newest first.</div>;
  }

  if (entries.length === 0) return <div className="px-4 py-3 text-muted">No matches for “{query.trim()}”.</div>;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex justify-end px-3 pb-1">
        <button onClick={() => setConfirm(true)} className="h-6 rounded px-2 text-xs text-muted hover:bg-raised hover:text-fg">
          Clear history
        </button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-3">
        {groupByDay(entries).map((g) => (
          <section key={g.label} aria-label={g.label}>
            <div className="px-2 pt-2 pb-1 text-[11px] tracking-wide text-muted uppercase">{g.label}</div>
            {g.items.map((e) => {
              const failed = e.error !== null || (e.status ?? 0) >= 400;
              return (
                <div key={e.id} className="group flex items-start rounded-lg hover:bg-raised/50">
                  <button
                    onClick={() => openCopy(e.request)}
                    title={e.error ?? `${e.url}${e.sizeBytes !== null ? ` · ${formatBytes(e.sizeBytes)}` : ""}`}
                    className="flex min-w-0 flex-1 flex-col gap-0.5 px-2 py-1.5 text-left"
                  >
                    <span className="flex min-w-0 items-center gap-1.5">
                      <span className={`w-[30px] shrink-0 font-mono text-[10px] font-semibold ${METHOD_TEXT[e.request.method] ?? ""}`}>
                        {shortMethod(e.request.method)}
                      </span>
                      <span className="truncate font-mono text-xs">{(e.request.url || e.url).replace(/^https?:\/\//, "")}</span>
                    </span>
                    <span className="flex items-center gap-2 pl-[36px] text-[11px] whitespace-nowrap text-muted">
                      <span className={failed ? "font-semibold text-danger" : "font-semibold text-ok"}>{e.error !== null ? "Failed" : e.status}</span>
                      {e.timeMs !== null && <span>{e.timeMs} ms</span>}
                      <span className="ml-auto">{timeLabel(e.at)}</span>
                    </span>
                    {e.environments.length > 0 && <span className="truncate pl-[36px] text-[11px] text-muted">{e.environments.join(" + ")}</span>}
                  </button>
                  <button
                    aria-label="Remove from history"
                    title="Remove"
                    onClick={() => remove(e.id)}
                    className="mt-1.5 mr-1 flex h-6 w-6 shrink-0 items-center justify-center rounded text-muted opacity-0 group-focus-within:opacity-100 group-hover:opacity-100 hover:bg-raised hover:text-fg"
                  >
                    <Icon name="trash" />
                  </button>
                </div>
              );
            })}
          </section>
        ))}
      </div>
      {confirm && (
        <ConfirmDialog
          title="Clear all history?"
          description={`This removes all ${all.length} entries. Saved requests and collections are not affected.`}
          itemsLabel=""
          items={[]}
          warnings={[]}
          confirmLabel="Clear history"
          onConfirm={() => {
            clear();
            setConfirm(false);
          }}
          onCancel={() => setConfirm(false)}
        />
      )}
    </div>
  );
}

import { useState } from "react";
import { hiddenHeaders, type BuiltRequest } from "../lib/buildRequest";
import type { KeyValue } from "../lib/types";
import KeyValueEditor from "./KeyValueEditor";

/** The Headers tab: your own headers, plus a read-only view of the ones sent automatically. */
export default function HeadersEditor({ rows, onChange, built }: { rows: KeyValue[]; onChange: (rows: KeyValue[]) => void; built: BuiltRequest }) {
  const [show, setShow] = useState(false);
  const hidden = hiddenHeaders(built);

  return (
    <div className="flex flex-col gap-3">
      <KeyValueEditor rows={rows} onChange={onChange} keyPlaceholder="Header" />
      <div className="flex flex-col gap-2">
        <button
          onClick={() => setShow((s) => !s)}
          aria-expanded={show}
          className="flex h-7 items-center gap-2 self-start rounded-lg px-2 text-xs text-muted hover:bg-raised hover:text-fg"
        >
          <span className={`flex transition-transform duration-150 ${show ? "rotate-90" : ""}`}>
            <svg width="10" height="10" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M5.5 3l5 5-5 5" />
            </svg>
          </span>
          {show ? "Hide" : "Show"} auto-generated headers ({hidden.length})
        </button>
        {show && (
          <div className="flex flex-col gap-1.5">
            <div className="overflow-hidden rounded-lg border border-raised bg-panel/50">
              {hidden.map((h) => (
                <div key={h.key} className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)_minmax(0,1fr)] items-center border-b border-raised px-3 py-1.5 font-mono text-xs last:border-b-0">
                  <span className="truncate text-muted">{h.key}</span>
                  <span className="truncate text-muted" title={h.value}>
                    {h.value}
                  </span>
                  <span className="truncate pl-3 font-sans text-[11px] text-muted">{h.source}</span>
                </div>
              ))}
              {hidden.length === 0 && <div className="px-3 py-2 text-xs text-muted">All of them are overridden by your own headers.</div>}
            </div>
            <div className="text-xs text-muted">Sent automatically. Add a header with the same name above to replace one.</div>
          </div>
        )}
      </div>
    </div>
  );
}

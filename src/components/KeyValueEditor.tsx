import { useState } from "react";
import VarInput from "./VarInput";
import type { KeyValue } from "../lib/types";

export default function KeyValueEditor({
  rows,
  onChange,
  keyPlaceholder = "key",
}: {
  rows: KeyValue[];
  onChange: (rows: KeyValue[]) => void;
  keyPlaceholder?: string;
}) {
  const [focusId, setFocusId] = useState<string | null>(null);
  const patch = (id: string, p: Partial<KeyValue>) => onChange(rows.map((r) => (r.id === id ? { ...r, ...p } : r)));
  const add = () => {
    const id = crypto.randomUUID();
    setFocusId(id);
    onChange([...rows, { id, key: "", value: "", enabled: true }]);
  };
  const field = "h-8 w-full rounded-md border border-transparent bg-transparent px-2 font-mono text-xs outline-none focus:border-line";

  return (
    <div className="flex flex-col gap-2">
      <div className="overflow-hidden rounded-lg border border-raised">
        {rows.length > 0 && (
          <div className="grid grid-cols-[36px_minmax(0,1fr)_minmax(0,1.5fr)_32px] border-b border-raised bg-panel/50 text-[11px] tracking-wide text-muted uppercase">
            <span />
            <span className="px-2 py-1">Key</span>
            <span className="px-2 py-1">Value</span>
            <span />
          </div>
        )}
        {rows.map((r) => (
          <div key={r.id} className="grid grid-cols-[36px_minmax(0,1fr)_minmax(0,1.5fr)_32px] items-center border-b border-raised last:border-b-0">
            <div className="flex justify-center">
              <input
                type="checkbox"
                aria-label="Enabled"
                checked={r.enabled}
                onChange={(e) => patch(r.id, { enabled: e.target.checked })}
                className="h-4 w-4 accent-accent"
              />
            </div>
            <input
              autoFocus={r.id === focusId}
              aria-label="Key"
              value={r.key}
              placeholder={keyPlaceholder}
              onChange={(e) => patch(r.id, { key: e.target.value })}
              className={`${field} ${r.enabled ? "" : "opacity-50"}`}
            />
            <VarInput
              aria-label="Value"
              value={r.value}
              placeholder="value"
              onChange={(value) => patch(r.id, { value })}
              className={`${field} ${r.enabled ? "" : "opacity-50"}`}
            />
            <button
              aria-label="Remove row"
              onClick={() => onChange(rows.filter((x) => x.id !== r.id))}
              className="flex h-6 w-6 items-center justify-center rounded text-muted hover:bg-raised"
            >
              ×
            </button>
          </div>
        ))}
        {rows.length === 0 && <div className="px-3 py-3 text-xs text-muted">Nothing here yet.</div>}
      </div>
      <button onClick={add} className="h-7 self-start rounded-lg border border-line px-3 text-xs">
        + Add
      </button>
    </div>
  );
}

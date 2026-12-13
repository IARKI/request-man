import { useScriptVars } from "../store/scriptVarStore";
import { useMemo, useState } from "react";
import { buildRequest } from "../lib/buildRequest";
import { isValidJson, prettyJson } from "../lib/format";
import { resolveVariables } from "../lib/resolve";
import type { BodyField, BodyType } from "../lib/types";
import { useEnvStore } from "../store/envStore";
import { useActiveTab, useRequestStore } from "../store/requestStore";

const TYPES: { id: BodyType; label: string }[] = [
  { id: "none", label: "None" },
  { id: "json", label: "JSON" },
  { id: "text", label: "Text" },
  { id: "xml", label: "XML" },
  { id: "urlencoded", label: "Form URL-encoded" },
  { id: "form-data", label: "Form data" },
];
const PLACEHOLDER: Record<string, string> = { json: '{\n  "name": "{{userName}}"\n}', text: "Plain text body", xml: "<user>\n  <name>{{userName}}</name>\n</user>" };

export default function BodyEditor() {
  const { draft } = useActiveTab();
  const patch = useRequestStore((s) => s.patch);
  const { body } = draft;
  const set = (p: Partial<typeof body>) => patch({ body: { ...body, ...p } });
  const collections = useEnvStore((s) => s.collections);
  const selected = useEnvStore((s) => s.selected);
  const scriptVars = useScriptVars((s) => s.vars);
  const jsonOk = useMemo(() => {
    if (body.type !== "json" || !body.content.trim()) return true;
    return isValidJson(buildRequest(draft, resolveVariables(collections, selected, null, scriptVars)).body ?? "");
  }, [body, draft, collections, selected, scriptVars]);
  const raw = body.type === "json" || body.type === "text" || body.type === "xml";

  return (
    <div className="flex flex-col gap-2.5">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
        {TYPES.map((t) => (
          <label key={t.id} className="flex items-center gap-1.5">
            <input type="radio" name="bodyType" checked={body.type === t.id} onChange={() => set({ type: t.id })} className="accent-accent" />
            {t.label}
          </label>
        ))}
        {body.type === "json" && (
          <button onClick={() => set({ content: prettyJson(body.content) })} className="ml-auto h-7 rounded-lg border border-line px-3 text-xs">
            Prettify
          </button>
        )}
      </div>
      {body.type === "none" && <div className="text-xs text-muted">This request has no body.</div>}
      {raw && (
        <>
          <textarea
            aria-label="Request body"
            value={body.content}
            spellCheck={false}
            onChange={(e) => set({ content: e.target.value })}
            placeholder={PLACEHOLDER[body.type]}
            className="h-36 w-full resize-y rounded-lg border border-line bg-bg p-3 font-mono text-xs outline-none focus:border-accent"
          />
          {!jsonOk && <div className="text-xs text-warn">Not valid JSON (checked after variables are filled in).</div>}
        </>
      )}
      {(body.type === "urlencoded" || body.type === "form-data") && <FieldsTable files={body.type === "form-data"} rows={body.fields} onChange={(fields) => set({ fields })} />}
    </div>
  );
}

function FieldsTable({ rows, onChange, files }: { rows: BodyField[]; onChange: (rows: BodyField[]) => void; files: boolean }) {
  const [focusId, setFocusId] = useState<string | null>(null);
  const patch = (id: string, p: Partial<BodyField>) => onChange(rows.map((r) => (r.id === id ? { ...r, ...p } : r)));
  const add = () => {
    const id = crypto.randomUUID();
    setFocusId(id);
    onChange([...rows, { id, key: "", value: "", enabled: true, kind: "text" }]);
  };
  const field = "h-8 w-full rounded-md border border-transparent bg-transparent px-2 font-mono text-xs outline-none focus:border-line";
  const cols = files ? "grid-cols-[36px_minmax(0,1fr)_84px_minmax(0,1.5fr)_32px]" : "grid-cols-[36px_minmax(0,1fr)_minmax(0,1.5fr)_32px]";

  return (
    <div className="flex flex-col gap-2">
      <div className="overflow-hidden rounded-lg border border-raised">
        {rows.length > 0 && (
          <div className={`grid ${cols} border-b border-raised bg-panel/50 text-[11px] tracking-wide text-muted uppercase`}>
            <span />
            <span className="px-2 py-1">Key</span>
            {files && <span className="px-2 py-1">Type</span>}
            <span className="px-2 py-1">{files ? "Value or file path" : "Value"}</span>
            <span />
          </div>
        )}
        {rows.map((r) => (
          <div key={r.id} className={`grid ${cols} items-center border-b border-raised last:border-b-0`}>
            <div className="flex justify-center">
              <input type="checkbox" aria-label="Enabled" checked={r.enabled} onChange={(e) => patch(r.id, { enabled: e.target.checked })} className="h-4 w-4 accent-accent" />
            </div>
            <input autoFocus={r.id === focusId} aria-label="Key" value={r.key} placeholder="key" onChange={(e) => patch(r.id, { key: e.target.value })} className={`${field} ${r.enabled ? "" : "opacity-50"}`} />
            {files && (
              <select aria-label="Field type" value={r.kind} onChange={(e) => patch(r.id, { kind: e.target.value as "text" | "file" })} className="mx-1 h-7 rounded-md border border-raised px-2 text-xs">
                <option value="text">Text</option>
                <option value="file">File</option>
              </select>
            )}
            <input aria-label="Value" value={r.value} placeholder={r.kind === "file" ? "/path/to/file" : "value"} onChange={(e) => patch(r.id, { value: e.target.value })} className={`${field} ${r.enabled ? "" : "opacity-50"}`} />
            <button aria-label="Remove row" onClick={() => onChange(rows.filter((x) => x.id !== r.id))} className="flex h-6 w-6 items-center justify-center rounded text-muted hover:bg-raised">
              ×
            </button>
          </div>
        ))}
        {rows.length === 0 && <div className="px-3 py-3 text-xs text-muted">Nothing here yet.</div>}
      </div>
      <div className="flex items-center gap-3">
        <button onClick={add} className="h-7 rounded-lg border border-line px-3 text-xs">
          + Add
        </button>
        {files && <span className="text-xs text-muted">File fields are read from disk by the desktop app when you send.</span>}
      </div>
    </div>
  );
}

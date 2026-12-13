import { useRef, useState } from "react";
import { parseImport, toCurl, toPostman, toRequestMan, type Imported } from "../lib/importExport";
import { toFlowBundle } from "../lib/flowExport";
import { findRequest, folderOptions } from "../lib/tree";
import type { Folder, RequestItem, Variable } from "../lib/types";
import { useCollectionStore } from "../store/collectionStore";
import { useEnvStore } from "../store/envStore";
import { useFlowStore } from "../store/flowStore";
import { useRequestStore } from "../store/requestStore";
import Dialog from "./Dialog";

const btn = "h-9 rounded-lg border border-line px-4";
const primary = "h-9 rounded-lg bg-accent px-4 font-semibold text-bg disabled:opacity-50";

export function ImportDialog({ onClose }: { onClose: () => void }) {
  const collections = useCollectionStore((s) => s.collections);
  const [text, setText] = useState("");
  const [target, setTarget] = useState<string>("");
  const [error, setError] = useState<string | null>(null);
  const file = useRef<HTMLInputElement>(null);
  const options = folderOptions(collections);

  const run = () => {
    let parsed: Imported;
    try {
      parsed = parseImport(text);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      return;
    }
    const store = useCollectionStore.getState();
    if (parsed.kind === "environments") {
      useEnvStore.getState().importEnvironments(parsed.envs.collections, parsed.envs.combos);
    } else if (parsed.kind === "flows") {
      if (parsed.folder.requests.length) store.importCollection(parsed.folder);
      useFlowStore.getState().addMany(parsed.flows);
    } else if (parsed.kind === "collection") {
      store.importCollection(parsed.folder);
    } else {
      let folderId = target || collections[0]?.id;
      if (!folderId || !findIn(store.collections, folderId)) folderId = store.addFolder(null, "Imported");
      store.addRequest(folderId, parsed.request);
      useRequestStore.getState().openRequest(parsed.request);
    }
    onClose();
  };

  return (
    <Dialog label="Import" onClose={onClose} width={560}>
      <div className="px-5 pt-5 pb-1 text-base font-semibold">Import</div>
      <div className="flex flex-col gap-3 px-5 py-4">
        <div className="text-muted">Paste a cURL command, a Postman or RequestMan collection, a RequestMan flow file, or a Postman or RequestMan environments file, or choose a file.</div>
        <textarea
          aria-label="Text to import"
          value={text}
          spellCheck={false}
          onChange={(e) => {
            setText(e.target.value);
            setError(null);
          }}
          placeholder={"curl -X POST https://api.example.com/users \\\n  -H 'Content-Type: application/json' \\\n  -d '{\"name\":\"Ada\"}'"}
          className="h-44 w-full resize-y rounded-lg border border-line bg-bg p-3 font-mono text-xs outline-none focus:border-accent"
        />
        <div className="flex items-center gap-3">
          <input
            ref={file}
            type="file"
            accept=".json,application/json,text/plain"
            className="hidden"
            onChange={async (e) => {
              const f = e.target.files?.[0];
              if (f) {
                setText(await f.text());
                setError(null);
              }
              e.target.value = "";
            }}
          />
          <button onClick={() => file.current?.click()} className={btn}>
            Choose file…
          </button>
          {!text.trim().startsWith("{") && (
            <label className="flex items-center gap-2 text-muted">
              cURL goes into
              <select value={target} onChange={(e) => setTarget(e.target.value)} className="h-9 rounded-lg border border-line px-3 text-fg">
                <option value="">{collections[0] ? collections[0].name : "a new “Imported” collection"}</option>
                {options.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.path}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>
        {error && (
          <div role="alert" className="text-danger">
            {error}
          </div>
        )}
      </div>
      <div className="flex justify-end gap-2 border-t border-raised px-5 py-3.5">
        <button onClick={onClose} className={btn}>
          Cancel
        </button>
        <button onClick={run} disabled={!text.trim()} className={primary}>
          Import
        </button>
      </div>
    </Dialog>
  );
}

const findIn = (cols: Folder[], id: string): boolean => cols.some((f) => f.id === id || findIn(f.folders, id));

export type ExportFormat = "postman" | "requestman";

export function ExportDialog({ target, format = "postman", onClose }: { target: { folder: Folder } | { request: RequestItem }; format?: ExportFormat; onClose: () => void }) {
  const isFolder = "folder" in target;
  const [copied, setCopied] = useState(false);
  const text = isFolder ? JSON.stringify(format === "requestman" ? toRequestMan(target.folder) : toPostman(target.folder), null, 2) : toCurl(target.request);
  const copy = async () => {
    await navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 1200);
  };
  const download = () => {
    const url = URL.createObjectURL(new Blob([text], { type: "application/json" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `${(isFolder ? target.folder.name : target.request.name).replace(/[^\w.-]+/g, "_")}.${format === "requestman" ? "requestman" : "postman_collection"}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  return (
    <Dialog label="Export" onClose={onClose} width={560}>
      <div className="px-5 pt-5 pb-1 text-base font-semibold">{isFolder ? `Export “${target.folder.name}” as ${format === "requestman" ? "RequestMan" : "Postman"} collection` : "Copy as cURL"}</div>
      <div className="flex flex-col gap-3 px-5 py-4">
        <textarea readOnly aria-label="Exported text" value={text} className="h-56 w-full resize-y rounded-lg border border-line bg-bg p-3 font-mono text-xs outline-none" onFocus={(e) => e.currentTarget.select()} />
        <div className="text-muted">{isFolder ? "Variables stay as {{names}}. Environments and secret variable values are never included; anything you typed straight into a request, such as a token, is." : "Variables stay as {{names}}; fill them in before running it elsewhere."}</div>
      </div>
      <div className="flex justify-end gap-2 border-t border-raised px-5 py-3.5">
        {isFolder && (
          <button onClick={download} className={btn}>
            Save as file
          </button>
        )}
        <button onClick={() => void copy()} className={btn}>
          {copied ? "Copied" : "Copy"}
        </button>
        <button onClick={onClose} className={primary}>
          Done
        </button>
      </div>
    </Dialog>
  );
}

export function CollectionVariablesDialog({ folder, onClose }: { folder: Folder; onClose: () => void }) {
  const setVariables = useCollectionStore((s) => s.setVariables);
  const [rows, setRows] = useState<Variable[]>(folder.variables ?? []);
  const patch = (i: number, p: Partial<Variable>) => setRows(rows.map((r, j) => (j === i ? { ...r, ...p } : r)));
  const cell = "h-8 w-full rounded-md border border-transparent bg-transparent px-2 font-mono text-xs outline-none focus:border-line";
  return (
    <Dialog label={`Variables of ${folder.name}`} onClose={onClose} width={560}>
      <div className="px-5 pt-5 pb-1 text-base font-semibold">Variables of “{folder.name}”</div>
      <div className="flex flex-col gap-3 px-5 py-4">
        <div className="text-muted">Available to every request in this collection, with or without an environment. A selected environment that defines the same name overrides them.</div>
        <div className="overflow-hidden rounded-lg border border-raised">
          {rows.map((r, i) => (
            <div key={i} className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)_64px_32px] items-center border-b border-raised last:border-b-0">
              <input aria-label="Name" value={r.key} placeholder="name" onChange={(e) => patch(i, { key: e.target.value })} className={cell} />
              <input aria-label="Value" type={r.secret ? "password" : "text"} value={r.value} placeholder="value" onChange={(e) => patch(i, { value: e.target.value })} className={cell} />
              <label className="flex items-center gap-1 text-xs text-muted">
                <input type="checkbox" checked={r.secret} onChange={(e) => patch(i, { secret: e.target.checked })} className="accent-accent" />
                secret
              </label>
              <button aria-label="Remove variable" onClick={() => setRows(rows.filter((_, j) => j !== i))} className="flex h-6 w-6 items-center justify-center rounded text-muted hover:bg-raised">
                ×
              </button>
            </div>
          ))}
          {rows.length === 0 && <div className="px-3 py-3 text-xs text-muted">No variables yet.</div>}
        </div>
        <button onClick={() => setRows([...rows, { key: "", value: "", secret: false }])} className="h-7 self-start rounded-lg border border-line px-3 text-xs">
          + Add
        </button>
      </div>
      <div className="flex justify-end gap-2 border-t border-raised px-5 py-3.5">
        <button onClick={onClose} className={btn}>
          Cancel
        </button>
        <button
          onClick={() => {
            setVariables(folder.id, rows.filter((r) => r.key.trim()));
            onClose();
          }}
          className={primary}
        >
          Save
        </button>
      </div>
    </Dialog>
  );
}

/** Export one flow with the requests it uses (and the flows those run first), as a file others can import. */
export function ExportFlowDialog({ flowId, onClose }: { flowId: string; onClose: () => void }) {
  const flows = useFlowStore((s) => s.flows);
  const collections = useCollectionStore((s) => s.collections);
  const flow = flows.find((f) => f.id === flowId);
  const [copied, setCopied] = useState(false);
  if (!flow) return null;
  const bundle = toFlowBundle(flow.name, [flow.id], flows, (id) => findRequest(collections, id)?.request);
  const text = JSON.stringify(bundle, null, 2);
  const extra = (bundle.flows as unknown[]).length - 1;
  const reqs = (bundle.requests as unknown[]).length;
  const download = () => {
    const url = URL.createObjectURL(new Blob([text], { type: "application/json" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `${flow.name.replace(/[^\w.-]+/g, "_")}.requestman-flow.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  return (
    <Dialog label="Export flow" onClose={onClose} width={560}>
      <div className="px-5 pt-5 pb-1 text-base font-semibold">Export “{flow.name}”</div>
      <div className="flex flex-col gap-3 px-5 py-4">
        <textarea readOnly aria-label="Exported text" value={text} className="h-56 w-full resize-y rounded-lg border border-line bg-bg p-3 font-mono text-xs outline-none" onFocus={(e) => e.currentTarget.select()} />
        <div className="text-muted">
          Includes {reqs} saved request{reqs === 1 ? "" : "s"}
          {extra > 0 ? ` and ${extra} more flow${extra === 1 ? "" : "s"} they run first` : ""}, so it works when imported elsewhere. Environments and secret variable values are never included; anything typed straight into a request, such as a token, is.
        </div>
      </div>
      <div className="flex justify-end gap-2 border-t border-raised px-5 py-3.5">
        <button onClick={download} className={btn}>
          Save as file
        </button>
        <button
          onClick={async () => {
            await navigator.clipboard.writeText(text);
            setCopied(true);
            setTimeout(() => setCopied(false), 1200);
          }}
          className={primary}
        >
          {copied ? "Copied" : "Copy"}
        </button>
        <button onClick={onClose} className={btn}>
          Close
        </button>
      </div>
    </Dialog>
  );
}

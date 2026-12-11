import { useMemo, useState } from "react";
import { hasSecrets, postmanFiles, requestManFile, resolveScope, type EnvScope } from "../lib/envExport";
import { useEnvStore } from "../store/envStore";
import Dialog from "./Dialog";

const btn = "h-9 rounded-lg border border-line px-4";

function Check({ label, hint, checked, onChange }: { label: string; hint?: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex cursor-pointer items-start gap-3">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="mt-0.5 accent-accent" />
      <span className="flex flex-col">
        <span>{label}</span>
        {hint && <span className="text-xs text-muted">{hint}</span>}
      </span>
    </label>
  );
}

const slug = (s: string) => s.replace(/[^\w.-]+/g, "_") || "environment";

export default function ExportEnvDialog({ scope, onClose }: { scope: EnvScope; onClose: () => void }) {
  const { collections, combos, selected } = useEnvStore();
  const src = useMemo(() => ({ collections, combos, selected }), [collections, combos, selected]);
  const r = useMemo(() => resolveScope(src, scope), [src, scope]);
  const many = r.envIds.length > 1;

  const [format, setFormat] = useState<"postman" | "requestman">("postman");
  // A combination only means something to Postman once it is merged into a single environment.
  const [merge, setMerge] = useState(scope.kind === "combo" || scope.kind === "selection");
  const [secrets, setSecrets] = useState(false);
  const [index, setIndex] = useState(0);
  const [copied, setCopied] = useState(false);

  const files = useMemo(
    () => (format === "postman" ? postmanFiles(src, r, merge && many, secrets) : [requestManFile(src, r, secrets, true)]),
    [format, src, r, merge, many, secrets],
  );
  const file = files[Math.min(index, files.length - 1)];
  const text = file ? JSON.stringify(file.json, null, 2) : "";

  const save = (f = file) => {
    if (!f) return;
    const url = URL.createObjectURL(new Blob([JSON.stringify(f.json, null, 2)], { type: "application/json" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `${slug(f.name)}.${format === "postman" ? "postman_environment" : "requestman_environments"}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  const copy = async () => {
    await navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 1200);
  };

  return (
    <Dialog label="Export environments" onClose={onClose} width={640}>
      <div className="px-5 pt-5 pb-1 text-base font-semibold">Export {r.title}</div>
      <div className="flex flex-col gap-3.5 px-5 py-4">
        {r.envIds.length === 0 ? (
          <div className="text-muted">There is nothing to export here yet.</div>
        ) : (
          <>
            <div className="flex items-center gap-3">
              <span className="text-[11px] tracking-wide text-muted uppercase">Format</span>
              <div role="radiogroup" aria-label="Format" className="flex gap-0.5 rounded-lg bg-bg p-[3px]">
                {([["postman", "Postman"], ["requestman", "RequestMan"]] as const).map(([k, l]) => (
                  <button key={k} role="radio" aria-checked={format === k} onClick={() => { setFormat(k); setIndex(0); }} className={`rounded-md px-3 py-1 text-xs ${format === k ? "bg-raised text-fg" : "text-muted"}`}>
                    {l}
                  </button>
                ))}
              </div>
            </div>

            {format === "postman" && many && (
              <Check
                label={scope.kind === "combo" || scope.kind === "selection" ? "Merge into one environment" : "Merge into a single environment"}
                hint={
                  merge
                    ? `One environment named “${r.mergedName}”. Variables are merged in priority order, so later collections override earlier ones, as they do when you pick this combination.`
                    : "One file per environment. Postman has no groups or combinations, so they are imported one by one."
                }
                checked={merge}
                onChange={(v) => { setMerge(v); setIndex(0); }}
              />
            )}
            {format === "requestman" && <div className="text-xs text-muted">Keeps collections, their pick-one or pick-many mode and order, colours, and the saved combos that use only these environments.</div>}
            {hasSecrets(src, r.envIds) && <Check label="Include secret values" hint="Off: secret variables are exported with an empty value." checked={secrets} onChange={setSecrets} />}

            {files.length > 1 && (
              <div role="tablist" aria-label="Files" className="flex flex-wrap gap-1.5">
                {files.map((f, i) => (
                  <button key={f.name + i} role="tab" aria-selected={i === index} onClick={() => setIndex(i)} className={`h-7 rounded-full border px-3 text-xs ${i === index ? "border-accent text-accent" : "border-line text-muted"}`}>
                    {f.name}
                  </button>
                ))}
              </div>
            )}
            <textarea readOnly aria-label="Exported text" value={text} onFocus={(e) => e.currentTarget.select()} className="h-56 w-full resize-y rounded-lg border border-line bg-bg p-3 font-mono text-xs outline-none" />
          </>
        )}
      </div>
      <div className="flex justify-end gap-2 border-t border-raised px-5 py-3.5">
        {files.length > 1 && (
          <button onClick={() => files.forEach((f, i) => setTimeout(() => save(f), i * 250))} className={btn}>
            Save all {files.length} files
          </button>
        )}
        <button onClick={() => save()} disabled={!file} className={btn}>
          Save as file
        </button>
        <button onClick={() => void copy()} disabled={!file} className={btn}>
          {copied ? "Copied" : "Copy"}
        </button>
        <button onClick={onClose} className="h-9 rounded-lg bg-accent px-4 font-semibold text-bg">
          Done
        </button>
      </div>
    </Dialog>
  );
}

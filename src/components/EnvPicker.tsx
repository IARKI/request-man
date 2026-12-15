import { useEffect, useMemo, useRef, useState } from "react";
import { resolveVariables } from "../lib/resolve";
import { TEMPLATES } from "../lib/templates";
import { useEnvStore } from "../store/envStore";
import ExportEnvDialog from "./ExportEnvDialog";
import NewCollectionDialog from "./NewCollectionDialog";

const pill = "rounded-full border border-line px-2 py-px text-[10px] text-muted";
const label = "text-[11px] tracking-wide text-muted uppercase";

export default function EnvPicker({ used, missing, onManage }: { used: string[]; missing: string[]; onManage: () => void }) {
  const { collections, combos, selected, loadError, toggle, clear, applyCombo, saveCombo, addTemplate } = useEnvStore();
  const [open, setOpen] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [dialog, setDialog] = useState(false);
  const [naming, setNaming] = useState<string | null>(null);
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!dialog && !root.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !dialog) setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open, dialog]);

  const active = useMemo(() => new Set(selected), [selected]);
  const chosen = useMemo(
    () => collections.flatMap((c) => c.environments).filter((e) => active.has(e.id)),
    [collections, active],
  );
  const resolved = useMemo(() => resolveVariables(collections, selected), [collections, selected]);
  const sameSet = (ids: string[]) => ids.length === selected.length && ids.every((id) => active.has(id));

  const commitCombo = () => {
    if (naming?.trim()) saveCombo(naming);
    setNaming(null);
  };

  return (
    <div ref={root} className="relative">
      <button
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-label="Choose environments"
        className={`flex h-9 items-center gap-2.5 rounded-lg border bg-bg px-3 ${open ? "border-accent" : "border-raised"}`}
      >
        <span className="flex">
          {chosen.map((e) => (
            <span key={e.id} className="-ml-1 h-2.5 w-2.5 rounded-full border-2 border-bg first:ml-0" style={{ background: e.color }} />
          ))}
        </span>
        <span className="max-w-64 truncate">{chosen.length ? chosen.map((e) => e.name).join(" + ") : "No environment"}</span>
        {chosen.length > 0 && <span className="rounded-full bg-raised px-1.5 text-[11px] text-muted">{chosen.length}</span>}
        <svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="#9aa1ac" strokeWidth="1.6" aria-hidden="true">
          <path d="M2 4.5l4 4 4-4" />
        </svg>
      </button>

      {open && (
        <div role="dialog" aria-label="Environments" className="absolute top-full right-0 z-10 mt-2 w-[700px] rounded-xl border border-line bg-panel shadow-2xl">
          {collections.length === 0 ? (
            <EmptyState onCreate={() => setDialog(true)} onTemplate={addTemplate} />
          ) : (
            <>
              <div className="flex flex-wrap items-center gap-2 border-b border-raised px-4 py-3.5">
                <span className={`${label} mr-1`}>Combos</span>
                {combos.map((c) => (
                  <button
                    key={c.id}
                    onClick={() => applyCombo(c.id)}
                    className={`h-7 rounded-full border px-3 text-xs ${sameSet(c.envIds) ? "border-accent bg-accent/15" : "border-line"}`}
                  >
                    {c.name}
                  </button>
                ))}
                {naming === null ? (
                  <button
                    onClick={() => setNaming("")}
                    disabled={selected.length === 0}
                    className="h-7 rounded-full border border-dashed border-line px-3 text-xs text-muted disabled:opacity-50"
                  >
                    + Save current
                  </button>
                ) : (
                  <input
                    autoFocus
                    value={naming}
                    placeholder="Combo name"
                    onChange={(e) => setNaming(e.target.value)}
                    onBlur={commitCombo}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") commitCombo();
                      if (e.key === "Escape") {
                        e.stopPropagation();
                        setNaming(null);
                      }
                    }}
                    className="h-7 w-40 rounded-full border border-accent bg-bg px-3 text-xs outline-none"
                  />
                )}
              </div>

              <div className="flex">
                <div className="max-h-[420px] w-[290px] shrink-0 overflow-y-auto border-r border-raised p-3">
                  <div className={`${label} flex justify-between px-1 pb-2.5`}>
                    <span>Environment collections</span>
                    <span>Lower wins ↓</span>
                  </div>
                  {collections.map((c) => (
                    <div key={c.id} className="mb-2.5 flex flex-col gap-1">
                      <div className="flex items-center justify-between px-1 pb-0.5">
                        <span className="text-xs font-semibold">{c.name}</span>
                        <span className={pill}>{c.mode === "one" ? "Pick one" : "Pick many"}</span>
                      </div>
                      {c.environments.length === 0 && <div className="px-2 py-1 text-xs text-muted">No environments yet</div>}
                      {c.environments.map((e) => {
                        const on = active.has(e.id);
                        return (
                          <button
                            key={e.id}
                            onClick={() => toggle(e.id)}
                            aria-pressed={on}
                            className={`flex w-full items-center gap-2.5 rounded-lg border px-2 py-1.5 text-left ${on ? "border-line bg-raised/60" : "border-transparent"}`}
                          >
                            <span
                              className={`flex h-[18px] w-[18px] shrink-0 items-center justify-center border-[1.5px] text-bg ${c.mode === "one" ? "rounded-full" : "rounded-[5px]"} ${on ? "border-accent bg-accent" : "border-[#5b616c]"}`}
                            >
                              {/* Drawn as shapes, not text glyphs: a glyph sits on the font's baseline, which is off-centre on some systems (Windows). */}
                              {on &&
                                (c.mode === "one" ? (
                                  <span className="h-2 w-2 rounded-full bg-bg" />
                                ) : (
                                  <svg width="10" height="10" viewBox="0 0 10 10" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                    <path d="M2 5.2l2.1 2.1L8 3" />
                                  </svg>
                                ))}
                            </span>
                            <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: e.color }} />
                            <span className="flex-1 truncate">{e.name}</span>
                            <span className="text-[11px] text-muted">{e.variables.length} vars</span>
                          </button>
                        );
                      })}
                    </div>
                  ))}
                  <button onClick={() => setDialog(true)} className="mt-1 h-7 rounded-lg border border-dashed border-line px-3 text-xs text-muted">
                    + New collection
                  </button>
                </div>

                <div className="max-h-[420px] min-w-0 flex-1 overflow-y-auto p-3">
                  <div className={`${label} px-1 pb-2`}>Resolved variables</div>
                  <div className="overflow-hidden rounded-lg border border-raised">
                    {resolved.map((r) => (
                      <div key={r.key} className="flex flex-col gap-0.5 border-b border-raised px-3 py-2 last:border-b-0">
                        <div className="flex items-center justify-between gap-2.5">
                          <span className="font-mono text-xs text-accent">{r.key}</span>
                          <span className="flex items-center gap-1.5 text-[11px] text-muted">
                            <span className="h-[7px] w-[7px] rounded-full" style={{ background: r.from.color }} />
                            {r.from.collection} · {r.from.environment}
                          </span>
                        </div>
                        <div className="truncate font-mono text-xs">{r.secret ? "••••••••" : r.value || <span className="text-muted">empty</span>}</div>
                        {r.overrides.length > 0 && <div className="text-[11px] text-warn">Overrides {r.overrides.join(", ")}</div>}
                      </div>
                    ))}
                    {resolved.length === 0 && (
                      <div className="px-3 py-4 text-xs text-muted">
                        No environment selected. Variables stay as typed.
                      </div>
                    )}
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-between gap-3 border-t border-raised px-4 py-2.5">
                {missing.length > 0 ? (
                  <div className="text-xs text-warn">⚠ Unresolved in this request: {missing.join(", ")}</div>
                ) : used.length > 0 ? (
                  <div className="text-xs text-ok">✓ All variables in this request resolve</div>
                ) : (
                  <div />
                )}
                <div className="flex gap-2">
                  <button
                    onClick={() => {
                      setOpen(false);
                      setExporting(true);
                    }}
                    disabled={selected.length === 0}
                    className="h-7 rounded-lg border border-line px-3 text-xs disabled:opacity-50"
                  >
                    Export…
                  </button>
                  <button onClick={clear} disabled={selected.length === 0} className="h-7 rounded-lg border border-line px-3 text-xs text-muted disabled:opacity-50">
                    Clear
                  </button>
                  <button
                    onClick={() => {
                      setOpen(false);
                      onManage();
                    }}
                    className="h-7 rounded-lg border border-line px-3 text-xs"
                  >
                    Manage environments…
                  </button>
                </div>
              </div>
            </>
          )}
          {loadError && <div className="border-t border-raised px-4 py-2 text-xs text-danger">{loadError}</div>}
        </div>
      )}

      {dialog && <NewCollectionDialog onClose={() => setDialog(false)} />}
      {exporting && <ExportEnvDialog scope={{ kind: "selection" }} onClose={() => setExporting(false)} />}
    </div>
  );
}

function EmptyState({ onCreate, onTemplate }: { onCreate: () => void; onTemplate: (k: (typeof TEMPLATES)[number]["key"]) => void }) {
  return (
    <div className="w-full">
      <div className="mx-auto flex max-w-[400px] flex-col items-center gap-2.5 px-7 pt-7 pb-5 text-center">
        <svg width="40" height="40" viewBox="0 0 40 40" fill="none" stroke="#a78bfa" strokeWidth="1.6" strokeLinejoin="round" aria-hidden="true">
          <path d="M20 6l14 7-14 7-14-7z" />
          <path d="M6 20l14 7 14-7" />
          <path d="M6 27l14 7 14-7" />
        </svg>
        <div className="text-base font-semibold">No environments yet</div>
        <div className="leading-relaxed text-muted">
          Environments hold variables like <span className="font-mono text-accent">{"{{baseUrl}}"}</span> so one request can run against staging,
          production or any customer. Group them into collections and combine them however you like.
        </div>
        <button onClick={onCreate} className="mt-1.5 h-9 rounded-lg bg-accent px-5 font-semibold text-bg">
          Create collection
        </button>
      </div>
      <div className="flex flex-col gap-2 border-t border-raised px-5 py-4">
        <div className={label}>Or start from a template</div>
        {TEMPLATES.map((t) => (
          <button key={t.key} onClick={() => onTemplate(t.key)} className="flex items-center gap-3 rounded-lg border border-raised bg-bg px-3 py-2.5 text-left">
            <span className="flex-1">
              <span className="block font-medium">{t.name}</span>
              <span className="mt-0.5 block text-xs text-muted">{t.summary}</span>
            </span>
            <span className={pill}>{t.mode === "one" ? "Pick one" : "Pick many"}</span>
          </button>
        ))}
      </div>
      <div className="border-t border-raised px-5 py-2.5 text-xs text-muted">
        You can send requests without any environment. Unresolved variables stay as typed.
      </div>
    </div>
  );
}

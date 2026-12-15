import { useState } from "react";
import { impactOfDeleting } from "../lib/envOps";
import { ENV_COLORS } from "../lib/templates";
import type { Variable } from "../lib/types";
import { useEnvStore } from "../store/envStore";
import ConfirmDialog from "./ConfirmDialog";
import Icon from "./Icon";
import ExportEnvDialog from "./ExportEnvDialog";
import NewCollectionDialog from "./NewCollectionDialog";
import type { EnvScope } from "../lib/envExport";

const label = "text-[11px] tracking-wide text-muted uppercase";
const input = "h-9 rounded-lg border border-line bg-bg px-3 outline-none focus:border-accent";
const squareBtn = "flex h-7 w-7 items-center justify-center rounded-lg border border-line text-muted hover:bg-raised hover:text-fg disabled:opacity-40";
const ghost = "h-7 rounded-lg border border-line px-3 text-xs disabled:opacity-40";
const danger = "h-7 rounded-lg border border-danger/40 px-3 text-xs text-danger";
const iconBtn = "flex h-6 w-6 items-center justify-center rounded text-muted hover:bg-raised disabled:opacity-30";
const grid = "grid grid-cols-[minmax(0,1fr)_minmax(0,2fr)_64px_minmax(0,1.2fr)_32px]";

export default function ManageEnvironments({ onDone }: { onDone: () => void }) {
  const s = useEnvStore();
  const [sel, setSel] = useState<{ c: string | null; e: string | null }>({ c: null, e: null });
  const [newCollection, setNewCollection] = useState(false);
  const [exporting, setExporting] = useState<EnvScope | null>(null);
  const [confirm, setConfirm] = useState<null | "collection" | "env">(null);

  const collIndex = Math.max(0, s.collections.findIndex((c) => c.id === sel.c));
  const collection = s.collections[collIndex];
  // Nothing selected, or a collection selected: show the collection. An environment selected: show only that.
  const env = sel.e ? collection?.environments.find((e) => e.id === sel.e) : undefined;
  const store = { collections: s.collections, combos: s.combos, selected: s.selected };

  const setVars = (vars: Variable[]) => env && s.setVariables(env.id, vars);
  const patchVar = (i: number, p: Partial<Variable>) => env && setVars(env.variables.map((v, n) => (n === i ? { ...v, ...p } : v)));
  const keyCount = (k: string) => env?.variables.filter((v) => v.key.trim() === k.trim()).length ?? 0;
  const alsoIn = (k: string) =>
    k.trim()
      ? s.collections.flatMap((c) => c.environments).filter((e) => e.id !== env?.id && e.variables.some((v) => v.key === k)).map((e) => e.name)
      : [];

  const addEnv = () => {
    if (!collection) return;
    const id = s.addEnvironment(collection.id);
    setSel({ c: collection.id, e: id });
  };

  const confirmProps = () => {
    if (confirm === "collection" && collection) {
      const ids = collection.environments.map((e) => e.id);
      const { activeNames, comboNames } = impactOfDeleting(store, ids);
      return {
        title: `Delete collection “${collection.name}”?`,
        description: "This permanently deletes the collection and every environment in it. This can’t be undone.",
        itemsLabel: "Environments that will be deleted",
        items: collection.environments.map((e) => ({ name: e.name, color: e.color, detail: `${e.variables.length} variables` })),
        warnings: [
          ...(activeNames.length ? [`${activeNames.join(", ")} ${activeNames.length > 1 ? "are" : "is"} active in your current selection and will be deselected.`] : []),
          ...(comboNames.length ? [`${comboNames.length} saved combo${comboNames.length > 1 ? "s" : ""} will lose these environments: ${comboNames.join(", ")}.`] : []),
        ],
        confirmLabel: `Delete collection and ${ids.length} environment${ids.length === 1 ? "" : "s"}`,
        onConfirm: () => {
          s.deleteCollection(collection.id);
          setSel({ c: null, e: null });
          setConfirm(null);
        },
      };
    }
    if (confirm === "env" && env) {
      const { activeNames, comboNames } = impactOfDeleting(store, [env.id]);
      return {
        title: `Delete environment “${env.name}”?`,
        description: "This permanently deletes the environment and its variables. This can’t be undone.",
        itemsLabel: "",
        items: [],
        warnings: [
          ...(activeNames.length ? ["It is active in your current selection and will be deselected."] : []),
          ...(comboNames.length ? [`It will be removed from saved combos: ${comboNames.join(", ")}.`] : []),
        ],
        confirmLabel: "Delete environment",
        onConfirm: () => {
          s.deleteEnvironment(env.id);
          setSel({ c: collection?.id ?? null, e: null });
          setConfirm(null);
        },
      };
    }
    return null;
  };
  const cp = confirmProps();

  return (
    <div className="flex h-full flex-col">
      <header className="flex h-12 shrink-0 items-center justify-between border-b border-raised bg-panel px-4">
        <span className="font-semibold">Manage environments</span>
        <button onClick={onDone} className="h-8 rounded-lg bg-accent px-4 font-semibold text-bg">
          Done
        </button>
      </header>

      <div className="flex min-h-0 flex-1">
        <aside className="flex w-80 shrink-0 flex-col gap-3 overflow-y-auto border-r border-raised bg-panel p-3.5">
          <div className="flex items-center justify-between">
            <div className={label}>Collections</div>
            <div className="flex gap-1.5">
              <button aria-label="Export all" title="Export all" onClick={() => setExporting({ kind: "all" })} disabled={s.collections.length === 0} className={squareBtn}>
                <Icon name="export" />
              </button>
              <button aria-label="New collection" title="New collection" onClick={() => setNewCollection(true)} className={squareBtn}>
                <Icon name="plus" />
              </button>
            </div>
          </div>
          {s.collections.length === 0 && <div className="text-muted">No collections yet. Create one to get started.</div>}
          {s.collections.map((c, ci) => (
            <div key={c.id} className="flex flex-col gap-1">
              <div className="flex items-center gap-1.5 px-1 py-1">
                <button onClick={() => setSel({ c: c.id, e: null })} aria-current={collection?.id === c.id && !env ? "true" : undefined} className={`flex-1 truncate rounded-md px-1.5 py-0.5 text-left font-semibold ${collection?.id === c.id && !env ? "bg-raised" : ""}`}>
                  {c.name}
                </button>
                <span className="rounded-full border border-line px-2 py-px text-[10px] text-muted">{c.mode === "one" ? "Pick one" : "Pick many"}</span>
                <button aria-label={`Move ${c.name} up`} disabled={ci === 0} onClick={() => s.moveCollection(c.id, -1)} className={iconBtn}>↑</button>
                <button aria-label={`Move ${c.name} down`} disabled={ci === s.collections.length - 1} onClick={() => s.moveCollection(c.id, 1)} className={iconBtn}>↓</button>
                <button
                  aria-label={`Add environment to ${c.name}`}
                  title="Add environment"
                  onClick={() => {
                    const id = s.addEnvironment(c.id);
                    setSel({ c: c.id, e: id });
                  }}
                  className={iconBtn}
                >
                  <Icon name="plus" size={12} />
                </button>
              </div>
              {c.environments.map((e, ei) => {
                const on = collection?.id === c.id && env?.id === e.id;
                return (
                  <div key={e.id} className={`flex items-center gap-1 rounded-lg border pr-1 ${on ? "border-line bg-raised" : "border-transparent"}`}>
                    <button onClick={() => setSel({ c: c.id, e: e.id })} className="flex flex-1 items-center gap-2.5 truncate py-1.5 pl-6 text-left">
                      <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: e.color }} />
                      <span className="truncate">{e.name}</span>
                    </button>
                    {on && (
                      <>
                        <button aria-label={`Move ${e.name} up`} disabled={ei === 0} onClick={() => s.moveEnvironment(e.id, -1)} className={iconBtn}>↑</button>
                        <button aria-label={`Move ${e.name} down`} disabled={ei === c.environments.length - 1} onClick={() => s.moveEnvironment(e.id, 1)} className={iconBtn}>↓</button>
                      </>
                    )}
                  </div>
                );
              })}
              {c.environments.length === 0 && <div className="py-1 pl-6 text-xs text-muted">No environments yet</div>}
            </div>
          ))}
        </aside>

        <main className="flex min-w-0 flex-1 flex-col gap-5 overflow-y-auto p-6">
          {!collection ? (
            <div className="m-auto text-center text-muted">
              <div className="mb-3">Create a collection to start adding environments.</div>
              <button onClick={() => setNewCollection(true)} className="h-9 rounded-lg bg-accent px-5 font-semibold text-bg">
                Create collection
              </button>
            </div>
          ) : (
            <>
              {!env ? (
                <>
              <section className="grid grid-cols-3 gap-4 rounded-xl border border-raised bg-panel p-4">
                <label className="flex flex-col gap-1.5">
                  <span className={label}>Collection name</span>
                  <input value={collection.name} onChange={(e) => s.renameCollection(collection.id, e.target.value)} className={input} />
                </label>
                <div className="flex flex-col gap-1.5">
                  <span className={label}>Selection</span>
                  <div className="flex h-9 rounded-lg bg-bg p-1">
                    {(["one", "many"] as const).map((m) => (
                      <button
                        key={m}
                        aria-pressed={collection.mode === m}
                        onClick={() => s.setMode(collection.id, m)}
                        className={`flex-1 rounded-md font-medium ${collection.mode === m ? "bg-raised" : "text-muted"}`}
                      >
                        {m === "one" ? "Pick one" : "Pick many"}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="flex flex-col gap-1.5">
                  <span className={label}>Priority</span>
                  <div className="flex h-9 items-center justify-between gap-2">
                    <span>
                      {collIndex + 1} of {s.collections.length}
                      {collIndex > 0 && <span className="text-muted"> · overrides {s.collections[collIndex - 1].name}</span>}
                    </span>
                    <span className="flex gap-1.5">
                      <button onClick={() => setExporting({ kind: "collection", id: collection.id })} className={ghost}>
                        Export…
                      </button>
                      <button onClick={() => setConfirm("collection")} className={danger}>
                        Delete collection…
                      </button>
                    </span>
                  </div>
                </div>
              </section>

                  {collection.environments.length === 0 && (
                <div className="flex flex-col items-start gap-3 text-muted">
                  <div>This collection has no environments yet.</div>
                  <button onClick={addEnv} className={ghost}>
                    + Environment
                  </button>
                </div>
                  )}
              <section className="flex flex-col gap-2.5">
                <div className="font-semibold">Saved combos</div>
                {s.combos.length === 0 && <div className="text-xs text-muted">None yet. Select environments in the picker and choose “+ Save current”.</div>}
                <div className="flex flex-wrap gap-2.5">
                  {s.combos.map((c) => {
                    const names = c.envIds.map((id) => s.collections.flatMap((x) => x.environments).find((e) => e.id === id)?.name).filter(Boolean);
                    return (
                      <div key={c.id} className="flex min-w-48 flex-col gap-1 rounded-xl border border-raised bg-panel px-3.5 py-2.5">
                        <div className="flex items-center gap-2">
                          <input
                            aria-label="Combo name"
                            value={c.name}
                            onChange={(e) => s.renameCombo(c.id, e.target.value)}
                            className="min-w-0 flex-1 bg-transparent font-medium outline-none"
                          />
                          <button aria-label={`Delete combo ${c.name}`} onClick={() => s.deleteCombo(c.id)} className={iconBtn}>×</button>
                        </div>
                        <div className="text-xs text-muted">{names.join(", ")}</div>
                        <button onClick={() => setExporting({ kind: "combo", id: c.id })} className="mt-1 self-start text-xs text-muted underline hover:text-fg">
                          Export for Postman…
                        </button>
                      </div>
                    );
                  })}
                </div>
              </section>
                </>
              ) : (
                <>
                  <section className="flex items-end gap-4">
                    <label className="flex flex-1 flex-col gap-1.5">
                      <span className={label}>Environment name</span>
                      <input value={env.name} onChange={(e) => s.updateEnvironment(env.id, { name: e.target.value })} className={`${input} text-base font-semibold`} />
                    </label>
                    <div className="flex flex-col gap-1.5">
                      <span className={label}>Color</span>
                      <div className="flex h-9 items-center gap-1.5">
                        {ENV_COLORS.map((col) => (
                          <button
                            key={col}
                            aria-label={`Color ${col}`}
                            aria-pressed={env.color === col}
                            onClick={() => s.updateEnvironment(env.id, { color: col })}
                            className={`h-5 w-5 rounded-full border-2 ${env.color === col ? "border-fg" : "border-transparent"}`}
                            style={{ background: col }}
                          />
                        ))}
                      </div>
                    </div>
                    <div className="mb-1 flex gap-1.5">
                      <button
                        onClick={() => {
                          const id = s.duplicateEnvironment(env.id);
                          if (id) setSel({ c: collection.id, e: id });
                        }}
                        className={ghost}
                      >
                        Duplicate
                      </button>
                      <button onClick={() => setExporting({ kind: "environment", id: env.id })} className={ghost}>
                        Export…
                      </button>
                      <button onClick={() => setConfirm("env")} className={danger}>
                        Delete environment…
                      </button>
                    </div>
                  </section>

                  <section className="flex flex-col gap-2.5">
                    <div className="flex items-center justify-between">
                      <div className="font-semibold">Variables</div>
                      <button onClick={() => setVars([...env.variables, { key: "", value: "", secret: false }])} className={ghost}>
                        + Variable
                      </button>
                    </div>
                    <div className="overflow-hidden rounded-lg border border-raised">
                      <div className={`${grid} bg-panel text-[11px] tracking-wide text-muted uppercase`}>
                        <div className="px-3.5 py-2">Key</div>
                        <div className="px-3.5 py-2">Value</div>
                        <div className="px-3.5 py-2">Secret</div>
                        <div className="px-3.5 py-2">Also set in</div>
                        <div />
                      </div>
                      {env.variables.map((v, i) => {
                        const dup = keyCount(v.key) > 1 && v.key.trim() !== "";
                        const also = alsoIn(v.key);
                        return (
                          <div key={i} className={`${grid} items-center border-t border-raised`}>
                            <div className="px-2 py-1.5">
                              <input
                                aria-label="Variable key"
                                value={v.key}
                                placeholder="key"
                                onChange={(e) => patchVar(i, { key: e.target.value })}
                                className={`h-8 w-full rounded-md border bg-transparent px-1.5 font-mono text-xs text-accent outline-none focus:border-line ${dup ? "border-warn" : "border-transparent"}`}
                              />
                              {dup && <div className="px-1.5 text-[11px] text-warn">Duplicate key</div>}
                            </div>
                            <div className="px-2 py-1.5">
                              <input
                                aria-label="Variable value"
                                type={v.secret ? "password" : "text"}
                                value={v.value}
                                placeholder="value"
                                onChange={(e) => patchVar(i, { value: e.target.value })}
                                className="h-8 w-full rounded-md border border-transparent bg-transparent px-1.5 font-mono text-xs outline-none focus:border-line"
                              />
                            </div>
                            <div className="px-3.5">
                              <input aria-label="Secret" type="checkbox" checked={v.secret} onChange={(e) => patchVar(i, { secret: e.target.checked })} className="h-4 w-4 accent-accent" />
                            </div>
                            <div className="truncate px-3.5 text-xs text-muted">{also.join(", ")}</div>
                            <button aria-label="Remove variable" onClick={() => setVars(env.variables.filter((_, n) => n !== i))} className={iconBtn}>
                              ×
                            </button>
                          </div>
                        );
                      })}
                      {env.variables.length === 0 && <div className="border-t border-raised px-3.5 py-3 text-xs text-muted">No variables yet.</div>}
                    </div>
                  </section>
                </>
              )}
            </>
          )}
        </main>
      </div>

      {exporting && <ExportEnvDialog scope={exporting} onClose={() => setExporting(null)} />}
      {newCollection && <NewCollectionDialog onClose={() => setNewCollection(false)} />}
      {cp && <ConfirmDialog {...cp} onCancel={() => setConfirm(null)} />}
    </div>
  );
}

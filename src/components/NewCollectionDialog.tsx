import { useEffect, useState } from "react";
import { useEnvStore } from "../store/envStore";

export default function NewCollectionDialog({ onClose }: { onClose: () => void }) {
  const collections = useEnvStore((s) => s.collections);
  const addCollection = useEnvStore((s) => s.addCollection);
  const [name, setName] = useState("");
  const [mode, setMode] = useState<"one" | "many">("one");

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    addCollection(name, mode);
    onClose();
  };

  const seg = (active: boolean) =>
    `flex-1 rounded-md py-1.5 font-medium ${active ? "bg-raised text-fg" : "text-muted"}`;

  return (
    <div className="fixed inset-0 z-20 flex items-start justify-center bg-black/60 pt-20" onMouseDown={onClose}>
      <form
        role="dialog"
        aria-label="New environment collection"
        onSubmit={submit}
        onMouseDown={(e) => e.stopPropagation()}
        className="w-[520px] rounded-2xl border border-line bg-panel shadow-2xl"
      >
        <div className="px-5 pt-5 pb-1">
          <div className="text-base font-semibold">New environment collection</div>
          <div className="mt-1 text-muted">
            Group related environments, like regions, teams or customers, and decide how they combine.
          </div>
        </div>

        <div className="flex flex-col gap-5 px-5 py-4">
          <label className="flex flex-col gap-1.5">
            <span className="text-[11px] tracking-wide text-muted uppercase">Name</span>
            <input
              autoFocus
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Region"
              className="h-9 rounded-lg border border-line bg-bg px-3 outline-none focus:border-accent"
            />
          </label>

          <div className="flex flex-col gap-1.5">
            <span className="text-[11px] tracking-wide text-muted uppercase">Selection</span>
            <div className="flex rounded-lg bg-bg p-1">
              <button type="button" aria-pressed={mode === "one"} onClick={() => setMode("one")} className={seg(mode === "one")}>
                Pick one
              </button>
              <button type="button" aria-pressed={mode === "many"} onClick={() => setMode("many")} className={seg(mode === "many")}>
                Pick many
              </button>
            </div>
            <div className="text-muted">
              {mode === "one"
                ? "At most one environment in this collection is active at a time. You can also leave it empty."
                : "Any number of environments in this collection can be active together, or none."}
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            <span className="text-[11px] tracking-wide text-muted uppercase">Priority · lower overrides higher</span>
            <div className="overflow-hidden rounded-lg border border-raised">
              {collections.map((c, i) => (
                <div key={c.id} className="border-b border-raised px-3 py-2 text-muted">
                  {i + 1} · {c.name}
                </div>
              ))}
              <div className="bg-accent/15 px-3 py-2">
                {collections.length + 1} · {name.trim() || "New collection"} <span className="text-accent">new</span>
              </div>
            </div>
          </div>
        </div>

        <div className="flex justify-end gap-2 border-t border-raised px-5 py-3.5">
          <button type="button" onClick={onClose} className="h-9 rounded-lg border border-line px-4">
            Cancel
          </button>
          <button
            type="submit"
            disabled={!name.trim()}
            className="h-9 rounded-lg bg-accent px-4 font-semibold text-bg disabled:opacity-50"
          >
            Create collection
          </button>
        </div>
      </form>
    </div>
  );
}

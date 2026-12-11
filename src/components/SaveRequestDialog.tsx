import { useEffect, useState } from "react";
import { folderOptions } from "../lib/tree";
import { requestSave } from "../store/actions";
import { useCollectionStore } from "../store/collectionStore";
import { useRequestStore } from "../store/requestStore";

const NEW = "__new__";

export default function SaveRequestDialog({ tabId }: { tabId: string }) {
  const collections = useCollectionStore((s) => s.collections);
  const tab = useRequestStore((s) => s.tabs.find((t) => t.id === tabId));
  const close = () => useRequestStore.setState({ saveDialogFor: null });
  const options = folderOptions(collections);

  const [name, setName] = useState(tab?.draft.name ?? "");
  const [where, setWhere] = useState(options[0]?.id ?? NEW);
  const [newName, setNewName] = useState("My collection");

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  if (!tab) return null;

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || (where === NEW && !newName.trim())) return;
    requestSave(tabId, where === NEW ? { name, newCollection: newName } : { name, folderId: where });
  };

  const field = "h-9 rounded-lg border border-line bg-bg px-3 outline-none focus:border-accent";

  return (
    <div className="fixed inset-0 z-20 flex items-start justify-center bg-black/60 pt-20" onMouseDown={close}>
      <form role="dialog" aria-label="Save request" onSubmit={submit} onMouseDown={(e) => e.stopPropagation()} className="w-[480px] rounded-2xl border border-line bg-panel shadow-2xl">
        <div className="px-5 pt-5 pb-1 text-base font-semibold">Save request</div>
        <div className="flex flex-col gap-4 px-5 py-4">
          <label className="flex flex-col gap-1.5">
            <span className="text-[11px] tracking-wide text-muted uppercase">Name</span>
            <input autoFocus value={name} onChange={(e) => setName(e.target.value)} onFocus={(e) => e.currentTarget.select()} className={field} />
          </label>
          <fieldset className="flex flex-col gap-1.5">
            <legend className="pb-1.5 text-[11px] tracking-wide text-muted uppercase">Save in</legend>
            <div className="max-h-48 overflow-y-auto rounded-lg border border-raised">
              {options.map((o) => (
                <label key={o.id} className="flex items-center gap-2 border-b border-raised px-3 py-2" style={{ paddingLeft: 12 + o.depth * 16 }}>
                  <input type="radio" name="where" checked={where === o.id} onChange={() => setWhere(o.id)} className="accent-accent" />
                  {o.name}
                </label>
              ))}
              <label className="flex items-center gap-2 px-3 py-2">
                <input type="radio" name="where" checked={where === NEW} onChange={() => setWhere(NEW)} className="accent-accent" />
                New collection
              </label>
            </div>
            {where === NEW && <input aria-label="New collection name" value={newName} onChange={(e) => setNewName(e.target.value)} className={field} />}
          </fieldset>
        </div>
        <div className="flex justify-end gap-2 border-t border-raised px-5 py-3.5">
          <button type="button" onClick={close} className="h-9 rounded-lg border border-line px-4">
            Cancel
          </button>
          <button type="submit" disabled={!name.trim()} className="h-9 rounded-lg bg-accent px-4 font-semibold text-bg disabled:opacity-50">
            Save
          </button>
        </div>
      </form>
    </div>
  );
}

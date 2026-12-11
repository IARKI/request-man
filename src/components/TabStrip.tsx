import { useEffect, useState } from "react";
import { isDirty, useRequestStore } from "../store/requestStore";
import ConfirmDialog from "./ConfirmDialog";
import { METHOD_TEXT, shortMethod } from "./Sidebar";

export default function TabStrip() {
  const { tabs, activeId, setActive, closeTab, newTab, moveTab } = useRequestStore();
  const [dragTab, setDragTab] = useState<string | null>(null);
  const [overTab, setOverTab] = useState<string | null>(null);
  const [closing, setClosing] = useState<string | null>(null);
  const closingTab = tabs.find((t) => t.id === closing);

  const tryClose = (id: string) => {
    const t = tabs.find((x) => x.id === id);
    if (t && isDirty(t)) setClosing(id);
    else closeTab(id);
  };

  // Ctrl/Cmd+W comes from App as an event so a tab with unsaved changes still asks first.
  useEffect(() => {
    const on = (e: Event) => tryClose((e as CustomEvent<string>).detail);
    window.addEventListener("requestman:close-tab", on);
    return () => window.removeEventListener("requestman:close-tab", on);
  });

  return (
    <div role="tablist" aria-label="Open requests" className="flex h-10 shrink-0 items-end gap-0.5 overflow-x-auto border-b border-raised bg-panel px-2">
      {tabs.map((t) => {
        const on = t.id === activeId;
        return (
          <div
            key={t.id}
            draggable
            onDragStart={(e) => {
              e.dataTransfer.effectAllowed = "move";
              setDragTab(t.id);
            }}
            onDragOver={(e) => {
              if (!dragTab) return;
              e.preventDefault();
              setOverTab(t.id);
            }}
            onDrop={(e) => {
              e.preventDefault();
              if (dragTab) moveTab(dragTab, t.id);
              setDragTab(null);
              setOverTab(null);
            }}
            onDragEnd={() => {
              setDragTab(null);
              setOverTab(null);
            }}
            className={`flex max-w-44 items-center rounded-t-lg border border-b-0 ${on ? "border-raised bg-bg" : "border-transparent text-muted"} ${overTab === t.id && dragTab !== t.id ? "shadow-[inset_2px_0_0_#a78bfa]" : ""}`}
          >
            <button role="tab" aria-selected={on} onClick={() => setActive(t.id)} className="flex min-w-0 items-center gap-1.5 py-2 pr-1 pl-2.5">
              <span className={`font-mono text-[10px] font-semibold ${METHOD_TEXT[t.draft.method] ?? ""}`}>{shortMethod(t.draft.method)}</span>
              <span className="truncate">{t.draft.name}</span>
              {isDirty(t) && <span aria-label="Unsaved changes" className="h-1.5 w-1.5 shrink-0 rounded-full bg-accent" />}
            </button>
            <button aria-label={`Close ${t.draft.name}`} onClick={() => tryClose(t.id)} className="mr-1.5 flex h-5 w-5 items-center justify-center rounded text-muted hover:bg-raised">
              ×
            </button>
          </div>
        );
      })}
      <button aria-label="New request tab" title="New request" onClick={newTab} className="mb-1 ml-1 flex h-7 w-7 items-center justify-center rounded-lg text-muted hover:bg-raised">
        +
      </button>

      {closingTab && (
        <ConfirmDialog
          title={`Close “${closingTab.draft.name}”?`}
          description="This request has unsaved changes that will be lost."
          itemsLabel=""
          items={[]}
          warnings={[]}
          confirmLabel="Close without saving"
          onConfirm={() => {
            closeTab(closingTab.id);
            setClosing(null);
          }}
          onCancel={() => setClosing(null)}
        />
      )}
    </div>
  );
}

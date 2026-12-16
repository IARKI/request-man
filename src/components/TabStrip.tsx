import { useEffect, useRef, useState } from "react";
import { isDirty, useRequestStore } from "../store/requestStore";
import ConfirmDialog from "./ConfirmDialog";
import Icon from "./Icon";
import { METHOD_TEXT, shortMethod } from "./Sidebar";

export default function TabStrip() {
  const { tabs, activeId, setActive, closeTab, newTab, moveTab } = useRequestStore();
  const [dragTab, setDragTab] = useState<string | null>(null);
  const [overTab, setOverTab] = useState<string | null>(null);
  const [closing, setClosing] = useState<string | null>(null);
  const closingTab = tabs.find((t) => t.id === closing);
  const list = useRef<HTMLDivElement>(null);

  const [overflowing, setOverflowing] = useState(false);
  const [listOpen, setListOpen] = useState(false);
  useEffect(() => {
    const el = list.current!;
    const check = () => setOverflowing(el.scrollWidth > el.clientWidth);
    check();
    const observer = new ResizeObserver(check);
    observer.observe(el);
    return () => observer.disconnect();
  }, [tabs.length]);

  // With more tabs than fit, keep the selected one in view.
  useEffect(() => {
    list.current?.querySelector('[aria-selected="true"]')?.parentElement?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [activeId, tabs.length]);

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
    <div className="flex min-w-0 flex-1 items-end border-b border-raised px-2">
      {/* Tabs narrow as they multiply, then scroll sideways. No scrollbar: it would not fit in this row. */}
      <div
        ref={list}
        role="tablist"
        aria-label="Open requests"
        onWheel={(e) => (e.currentTarget.scrollLeft += e.deltaY)}
        className="flex min-w-0 items-end gap-0.5 overflow-x-auto overflow-y-hidden [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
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
              className={`flex h-10 max-w-44 min-w-28 items-center rounded-t-lg border border-b-0 ${on ? "border-raised bg-bg" : "border-transparent text-muted"} ${overTab === t.id && dragTab !== t.id ? "shadow-[inset_2px_0_0_#a78bfa]" : ""}`}
            >
              <button role="tab" aria-selected={on} onClick={() => setActive(t.id)} className="flex min-w-0 flex-1 items-center gap-1.5 py-2 pr-1 pl-2.5">
                <span className={`font-mono text-[10px] font-semibold ${METHOD_TEXT[t.draft.method] ?? ""}`}>{shortMethod(t.draft.method)}</span>
                <span className="truncate">{t.draft.name}</span>
                {isDirty(t) && <span aria-label="Unsaved changes" className="h-1.5 w-1.5 shrink-0 rounded-full bg-accent" />}
              </button>
              <button aria-label={`Close ${t.draft.name}`} onClick={() => tryClose(t.id)} className="mr-1.5 flex h-5 w-5 shrink-0 items-center justify-center rounded text-muted hover:bg-raised">
                ×
              </button>
            </div>
          );
        })}
      </div>
      <button aria-label="New request tab" title="New request" onClick={newTab} className="mb-1.5 ml-1 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-muted hover:bg-raised">
        +
      </button>

      {overflowing && (
        <div
          className="relative mb-1.5 ml-1 shrink-0"
          onKeyDown={(e) => e.key === "Escape" && setListOpen(false)}
          onBlur={(e) => !e.currentTarget.contains(e.relatedTarget) && setListOpen(false)}
        >
          <button
            aria-label="All open tabs"
            title="All open tabs"
            aria-expanded={listOpen}
            // WebKit does not focus a clicked button, and the list closes when focus leaves.
            onClick={(e) => {
              e.currentTarget.focus();
              setListOpen(!listOpen);
            }}
            className={`flex h-7 items-center gap-1 rounded-lg border px-2 text-xs whitespace-nowrap ${listOpen ? "border-accent text-fg" : "border-raised text-muted hover:text-fg"}`}
          >
            {tabs.length}
            <span className="flex rotate-90">
              <Icon name="chevron" size={10} />
            </span>
          </button>
          {listOpen && (
            <ul aria-label="All open tabs" className="absolute top-full right-0 z-40 mt-2 max-h-[60vh] w-72 overflow-y-auto rounded-xl border border-line bg-panel py-1 shadow-2xl">
              {tabs.map((t) => (
                <li
                  key={t.id}
                  // Room on the right: some systems draw the scrollbar over the content.
                  className={`flex items-center pr-6 ${t.id === activeId ? "bg-raised" : "hover:bg-raised/50"}`}
                >
                  <button
                    aria-current={t.id === activeId}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => {
                      setActive(t.id);
                      setListOpen(false);
                    }}
                    className="flex min-w-0 flex-1 items-center gap-2 py-1.5 pl-3 text-left"
                  >
                    <span className={`w-[30px] shrink-0 font-mono text-[10px] font-semibold ${METHOD_TEXT[t.draft.method] ?? ""}`}>{shortMethod(t.draft.method)}</span>
                    <span className="truncate">{t.draft.name}</span>
                    {isDirty(t) && <span aria-label="Unsaved changes" className="h-1.5 w-1.5 shrink-0 rounded-full bg-accent" />}
                  </button>
                  <button aria-label={`Close ${t.draft.name}`} onMouseDown={(e) => e.preventDefault()} onClick={() => tryClose(t.id)} className="flex h-5 w-5 shrink-0 items-center justify-center rounded text-muted hover:bg-line">
                    ×
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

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

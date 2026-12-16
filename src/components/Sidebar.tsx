import { useState } from "react";
import { countContents, findFolder } from "../lib/tree";
import type { Folder, RequestItem } from "../lib/types";
import { createRequestIn, deleteNode, duplicateRequest, renameNode } from "../store/actions";
import { useCollectionStore } from "../store/collectionStore";
import { useActiveTab, useRequestStore } from "../store/requestStore";
import ConfirmDialog from "./ConfirmDialog";
import { CollectionVariablesDialog, ExportDialog, ImportDialog, type ExportFormat } from "./ImportExportDialogs";
import HistoryPanel from "./HistoryPanel";
import FlowsPanel from "./FlowsPanel";
import { useFlowUi } from "../store/flowUiStore";
import { filterFolders } from "../lib/search";
import Icon from "./Icon";
import RowMenu from "./RowMenu";

export const METHOD_TEXT: Record<string, string> = {
  GET: "text-ok",
  POST: "text-warn",
  PUT: "text-[#38bdf8]",
  PATCH: "text-accent",
  DELETE: "text-danger",
  HEAD: "text-[#2dd4bf]",
  OPTIONS: "text-[#f472b6]",
};

export const shortMethod = (m: string) => (m === "DELETE" ? "DEL" : m === "OPTIONS" ? "OPT" : m);
const act = "flex h-6 w-6 items-center justify-center rounded text-muted hover:bg-raised hover:text-fg";
const actions = "flex shrink-0 opacity-0 group-focus-within:opacity-100 group-hover:opacity-100";

export default function Sidebar() {
  const { collections, addFolder } = useCollectionStore();
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [renaming, setRenaming] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<string | null>(null);
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const view = useFlowUi((s) => s.view);
  const setView = useFlowUi((s) => s.setView);
  const [query, setQuery] = useState("");
  const searching = query.trim() !== "" && view === "collections";
  const shown = searching ? filterFolders(collections, query) : collections;

  const toggle = (id: string) =>
    setCollapsed((s) => {
      const n = new Set(s);
      if (!n.delete(id)) n.add(id);
      return n;
    });

  const [dragId, setDragId] = useState<string | null>(null);
  const [drop, setDrop] = useState<{ id: string; pos: DropPos } | null>(null);
  const move = useCollectionStore((s) => s.move);
  const expand = (id: string) =>
    setCollapsed((s) => {
      const n = new Set(s);
      n.delete(id);
      return n;
    });
  const draggedFolder = dragId ? findFolder(collections, dragId) : null;

  const newCollection = () => {
    setRenaming(addFolder(null, "New collection"));
  };

  const doomed = confirm ? findFolder(collections, confirm) : null;
  const doomedReq = confirm && !doomed ? confirm : null;

  const ctx = { collapsed: searching ? new Set<string>() : collapsed, toggle, expand, dragId, setDragId, drop, setDrop, renaming, setRenaming, setConfirm, setDialog };

  return (
    <aside className="flex w-64 shrink-0 flex-col border-r border-raised bg-panel">
      <div className="flex h-12 shrink-0 items-center border-b border-raised px-2">
        <div role="tablist" aria-label="Sidebar" className="flex flex-1 rounded-lg bg-bg p-0.5">
          {(["collections", "history", "flows"] as const).map((v) => (
            <button
              key={v}
              role="tab"
              aria-selected={view === v}
              onClick={() => {
                setView(v);
                setQuery("");
              }}
              className={`flex-1 rounded-md py-1 text-xs font-medium capitalize ${view === v ? "bg-raised text-fg" : "text-muted"}`}
            >
              {v}
            </button>
          ))}
        </div>
      </div>
      <div className="flex shrink-0 items-center gap-1.5 px-2 py-2">
        <input
          type="search"
          aria-label={view === "history" ? "Search history" : view === "flows" ? "Search flows" : "Search collections"}
          placeholder={view === "history" ? "Search history" : view === "flows" ? "Search flows" : "Search"}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => e.key === "Escape" && setQuery("")}
          className="h-8 min-w-0 flex-1 rounded-lg border border-line bg-bg px-2.5 text-xs outline-none placeholder:text-muted focus:border-accent"
        />
        {view === "collections" && (
          <>
            <button onClick={() => setDialog({ kind: "import" })} className="h-8 rounded px-1.5 text-xs text-muted hover:bg-raised hover:text-fg">
              Import
            </button>
            <button aria-label="New collection" title="New collection" onClick={newCollection} className={act}>
              <Icon name="plus" />
            </button>
          </>
        )}
      </div>
      {view === "history" ? (
        <HistoryPanel query={query} />
      ) : view === "flows" ? (
        <FlowsPanel query={query} />
      ) : (
      <nav
        aria-label="Collections"
        className="min-h-0 flex-1 overflow-y-auto px-2 pb-3"
        onDragOver={(e) => {
          if (draggedFolder) e.preventDefault();
        }}
        onDrop={(e) => {
          if (!draggedFolder) return;
          e.preventDefault();
          move(draggedFolder.id, null);
          setDragId(null);
          setDrop(null);
        }}
      >
        {searching && shown.length === 0 && <div className="px-2 py-3 text-muted">No matches for “{query.trim()}”.</div>}
        {!searching && collections.length === 0 && (
          <div className="flex flex-col items-start gap-3 px-2 py-3 text-muted">
            <div className="leading-relaxed">Save requests into collections to find them again.</div>
            <button onClick={newCollection} className="h-8 rounded-lg border border-line px-3 text-fg">
              Create collection
            </button>
          </div>
        )}
        {shown.map((f) => (
          <FolderNode key={f.id} folder={f} depth={0} parentId={null} {...ctx} />
        ))}
      </nav>
      )}

      {dialog?.kind === "import" && <ImportDialog onClose={() => setDialog(null)} />}
      {dialog?.kind === "export" && <ExportDialog target={{ folder: dialog.folder }} format={dialog.format} onClose={() => setDialog(null)} />}
      {dialog?.kind === "variables" && <CollectionVariablesDialog folder={dialog.folder} onClose={() => setDialog(null)} />}

      {doomed && (
        <ConfirmDialog
          title={`Delete “${doomed.name}”?`}
          description="This permanently deletes the folder and everything in it. This can’t be undone."
          itemsLabel="Will be deleted"
          items={[{ name: doomed.name, color: "#9aa1ac", detail: summary(doomed) }]}
          warnings={[]}
          confirmLabel="Delete"
          onConfirm={() => {
            deleteNode(doomed.id);
            setConfirm(null);
          }}
          onCancel={() => setConfirm(null)}
        />
      )}
      {doomedReq && (
        <ConfirmDialog
          title="Delete this request?"
          description="This permanently deletes the saved request. This can’t be undone."
          itemsLabel=""
          items={[]}
          warnings={[]}
          confirmLabel="Delete request"
          onConfirm={() => {
            deleteNode(doomedReq);
            setConfirm(null);
          }}
          onCancel={() => setConfirm(null)}
        />
      )}
    </aside>
  );
}

function summary(f: Folder) {
  const c = countContents(f);
  return `${c.requests} request${c.requests === 1 ? "" : "s"}${c.folders ? ` · ${c.folders} folder${c.folders === 1 ? "" : "s"}` : ""}`;
}

type DropPos = "before" | "after" | "into";

interface Ctx {
  collapsed: Set<string>;
  toggle: (id: string) => void;
  expand: (id: string) => void;
  dragId: string | null;
  setDragId: (id: string | null) => void;
  drop: { id: string; pos: DropPos } | null;
  setDrop: (d: { id: string; pos: DropPos } | null) => void;
  renaming: string | null;
  setRenaming: (id: string | null) => void;
  setConfirm: (id: string | null) => void;
  setDialog: (d: Dialog | null) => void;
}

type Dialog = { kind: "import" } | { kind: "export"; folder: Folder; format: ExportFormat } | { kind: "variables"; folder: Folder };

function NameInput({ initial, onDone }: { initial: string; onDone: (name: string | null) => void }) {
  return (
    <input
      autoFocus
      defaultValue={initial}
      aria-label="Name"
      onFocus={(e) => e.currentTarget.select()}
      onBlur={(e) => onDone(e.currentTarget.value)}
      onKeyDown={(e) => {
        if (e.key === "Enter") e.currentTarget.blur();
        if (e.key === "Escape") onDone(null);
      }}
      className="h-6 min-w-0 flex-1 rounded border border-accent bg-bg px-1.5 outline-none"
    />
  );
}

function FolderNode({ folder, depth, parentId, ...ctx }: { folder: Folder; depth: number; parentId: string | null } & Ctx) {
  const addFolder = useCollectionStore((s) => s.addFolder);
  const collections = useCollectionStore((s) => s.collections);
  const move = useCollectionStore((s) => s.move);
  const dragged = ctx.dragId ? findFolder(collections, ctx.dragId) : null;
  // A folder cannot be dropped on itself or anything inside it.
  const blocked = ctx.dragId === folder.id || (dragged !== null && findFolder([dragged], folder.id) !== null);
  const dropHere = ctx.drop?.id === folder.id ? ctx.drop.pos : null;

  const onDragOver = (e: React.DragEvent) => {
    e.stopPropagation();
    if (!ctx.dragId || blocked) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";
    const r = e.currentTarget.getBoundingClientRect();
    const pos: DropPos = dragged && (e.clientY - r.top) / r.height < 0.3 ? "before" : "into";
    if (ctx.drop?.id !== folder.id || ctx.drop.pos !== pos) ctx.setDrop({ id: folder.id, pos });
  };
  const onDrop = (e: React.DragEvent) => {
    e.stopPropagation();
    if (!ctx.dragId || blocked || !ctx.drop) return;
    e.preventDefault();
    if (ctx.drop.pos === "before") move(ctx.dragId, parentId, folder.id);
    else {
      move(ctx.dragId, folder.id);
      ctx.expand(folder.id);
    }
    ctx.setDragId(null);
    ctx.setDrop(null);
  };

  const open = !ctx.collapsed.has(folder.id);
  const pad = { paddingLeft: 6 + depth * 10 };

  return (
    <div>
      <div
        className={`group flex items-center rounded-lg hover:bg-raised/50 ${dropHere === "into" ? "bg-accent/20 ring-1 ring-accent" : ""}`}
        style={{ ...pad, boxShadow: dropHere === "before" ? "inset 0 2px 0 0 #a78bfa" : undefined }}
        draggable={ctx.renaming !== folder.id}
        onDragStart={(e) => {
          e.dataTransfer.effectAllowed = "move";
          e.dataTransfer.setData("text/plain", folder.id);
          ctx.setDragId(folder.id);
        }}
        onDragEnd={() => {
          ctx.setDragId(null);
          ctx.setDrop(null);
        }}
        onDragOver={onDragOver}
        onDrop={onDrop}
      >
        <button
          aria-label={open ? "Collapse" : "Expand"}
          aria-expanded={open}
          onClick={() => ctx.toggle(folder.id)}
          className="flex h-6 w-4 shrink-0 items-center justify-center text-muted"
        >
          <span className={`flex transition-transform duration-150 ${open ? "rotate-90" : ""}`}>
            <Icon name="chevron" size={12} />
          </span>
        </button>
        {ctx.renaming === folder.id ? (
          <NameInput
            initial={folder.name}
            onDone={(n) => {
              if (n !== null) renameNode(folder.id, n);
              ctx.setRenaming(null);
            }}
          />
        ) : (
          <button onClick={() => ctx.toggle(folder.id)} onDoubleClick={() => ctx.setRenaming(folder.id)} className="min-w-0 flex-1 truncate py-1.5 text-left font-medium">
            {folder.name}
          </button>
        )}
        <div className={`${actions} items-center`}>
          <RowMenu
            label={`Actions for ${folder.name}`}
            items={[
              { label: "New request", onSelect: () => createRequestIn(folder.id) },
              { label: "New folder", onSelect: () => ctx.setRenaming(addFolder(folder.id, "New folder")) },
              ...(depth === 0
                ? [
                    { label: "Variables…", onSelect: () => ctx.setDialog({ kind: "variables", folder }), separated: true },
                    {
                      label: "Export as",
                      submenu: [
                        { label: "Postman", onSelect: () => ctx.setDialog({ kind: "export", folder, format: "postman" }) },
                        { label: "RequestMan", onSelect: () => ctx.setDialog({ kind: "export", folder, format: "requestman" }) },
                      ],
                    },
                  ]
                : []),
              { label: "Rename", onSelect: () => ctx.setRenaming(folder.id), separated: true },
              { label: "Delete", onSelect: () => ctx.setConfirm(folder.id), danger: true },
            ]}
          />
        </div>
      </div>
      {open && (
        <>
          {folder.folders.map((f) => (
            <FolderNode key={f.id} folder={f} depth={depth + 1} parentId={folder.id} {...ctx} />
          ))}
          {folder.requests.map((r) => (
            <RequestRow key={r.id} req={r} depth={depth + 1} parent={folder} {...ctx} />
          ))}
          {folder.folders.length + folder.requests.length === 0 && (
            <div className="py-1 text-xs text-muted" style={{ paddingLeft: 6 + (depth + 1) * 10 + 16 }}>
              Empty
            </div>
          )}
        </>
      )}
    </div>
  );
}

function RequestRow({ req, depth, parent, ...ctx }: { req: RequestItem; depth: number; parent: Folder } & Ctx) {
  const openRequest = useRequestStore((s) => s.openRequest);
  const active = useActiveTab().id === req.id;
  const collections = useCollectionStore((s) => s.collections);
  const move = useCollectionStore((s) => s.move);
  // Only requests can be placed between requests.
  const canDrop = ctx.dragId !== null && ctx.dragId !== req.id && findFolder(collections, ctx.dragId) === null;
  const dropHere = ctx.drop?.id === req.id ? ctx.drop.pos : null;

  const onDragOver = (e: React.DragEvent) => {
    e.stopPropagation();
    if (!canDrop) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";
    const r = e.currentTarget.getBoundingClientRect();
    const pos: DropPos = e.clientY - r.top < r.height / 2 ? "before" : "after";
    if (ctx.drop?.id !== req.id || ctx.drop.pos !== pos) ctx.setDrop({ id: req.id, pos });
  };
  const onDrop = (e: React.DragEvent) => {
    e.stopPropagation();
    if (!canDrop || !ctx.dragId || !ctx.drop) return;
    e.preventDefault();
    const i = parent.requests.findIndex((r) => r.id === req.id);
    const before = ctx.drop.pos === "before" ? req.id : parent.requests[i + 1]?.id;
    move(ctx.dragId, parent.id, before);
    ctx.setDragId(null);
    ctx.setDrop(null);
  };

  return (
    <div
      className={`group flex items-center rounded-lg ${active ? "bg-raised" : "hover:bg-raised/50"}`}
      style={{
        paddingLeft: 6 + depth * 10 + 16,
        boxShadow: dropHere === "before" ? "inset 0 2px 0 0 #a78bfa" : dropHere === "after" ? "inset 0 -2px 0 0 #a78bfa" : undefined,
      }}
      draggable={ctx.renaming !== req.id}
      onDragStart={(e) => {
        e.dataTransfer.effectAllowed = "move";
        e.dataTransfer.setData("text/plain", req.id);
        ctx.setDragId(req.id);
      }}
      onDragEnd={() => {
        ctx.setDragId(null);
        ctx.setDrop(null);
      }}
      onDragOver={onDragOver}
      onDrop={onDrop}
    >
      {ctx.renaming === req.id ? (
        <NameInput
          initial={req.name}
          onDone={(n) => {
            if (n !== null) renameNode(req.id, n);
            ctx.setRenaming(null);
          }}
        />
      ) : (
        <button onClick={() => openRequest(req)} onDoubleClick={() => ctx.setRenaming(req.id)} aria-current={active} className="flex min-w-0 flex-1 items-center gap-1.5 py-1.5 text-left">
          <span className={`w-[30px] shrink-0 font-mono text-[10px] font-semibold ${METHOD_TEXT[req.method] ?? ""}`}>{shortMethod(req.method)}</span>
          <span className="truncate">{req.name}</span>
        </button>
      )}
      <div className={`${actions} items-center`}>
        <RowMenu
          label={`Actions for ${req.name}`}
          items={[
            { label: "Duplicate", onSelect: () => duplicateRequest(req.id) },
            { label: "Rename", onSelect: () => ctx.setRenaming(req.id), separated: true },
            { label: "Delete", onSelect: () => ctx.setConfirm(req.id), danger: true },
          ]}
        />
      </div>
    </div>
  );
}

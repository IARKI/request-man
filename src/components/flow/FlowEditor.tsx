import { Background, BackgroundVariant, Controls, ReactFlow, ReactFlowProvider, useReactFlow, type Connection, type Edge, type Node, type NodeChange } from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import { useCallback, useMemo, useRef, useState } from "react";
import { canLinkRequest } from "../../lib/flowDeps";
import { newDecisionBlock, newFinalBlock, newRequestBlock, newSetVarBlock, removeBlock, uniqueKey } from "../../lib/flowModel";
import { runFlowNow } from "../../lib/flowRuntime";
import type { Flow, FlowBlock, FlowRunResult, TraceStep } from "../../lib/flowTypes";
import { hasErrors, validateFlow } from "../../lib/flowValidate";
import { findRequest } from "../../lib/tree";
import { useCollectionStore } from "../../store/collectionStore";
import { useFlowStore } from "../../store/flowStore";
import { ExportFlowDialog } from "../ImportExportDialogs";
import RequestPickerDialog from "./RequestPickerDialog";
import FlowInspector, { StartInspector } from "./FlowInspector";
import { nodeTypes, type BlockData, type RunState, type StartData } from "./FlowNodes";
import FlowTrace from "./FlowTrace";

const START = "__start";
const edgeColor = (h: string) => (h === "error" ? "#f87171" : h === "else" ? "#9aa1ac" : h === "next" ? "#4ade80" : "#a78bfa");

/** Connections of a flow as canvas edges. */
function edgesOf(flow: Flow, taken: Set<string>): Edge[] {
  const out: Edge[] = [];
  const add = (source: string, handle: string, target: string | null) => {
    if (!target) return;
    const id = `${source}:${handle}`;
    const on = taken.has(id);
    out.push({ id, source, sourceHandle: handle, target, targetHandle: "in", animated: on, style: { stroke: on ? "#a78bfa" : edgeColor(handle), strokeWidth: on ? 3 : 1.6 }, markerEnd: { type: "arrowclosed" as never, color: on ? "#a78bfa" : edgeColor(handle) } });
  };
  add(START, "start", flow.start);
  for (const b of flow.blocks) {
    if (b.type === "request") {
      add(b.id, "next", b.next);
      add(b.id, "error", b.onError);
    } else if (b.type === "setvar") {
      add(b.id, "next", b.next);
    } else if (b.type === "decision") {
      b.branches.forEach((br) => add(b.id, `b:${br.id}`, br.to));
      add(b.id, "else", b.else);
    }
  }
  return out;
}

/** Point a port at a block (or at nothing). */
function connect(flow: Flow, source: string, handle: string, target: string | null): Flow {
  if (source === START) return { ...flow, start: target };
  return {
    ...flow,
    blocks: flow.blocks.map((b): FlowBlock => {
      if (b.id !== source) return b;
      if (b.type === "request") return handle === "error" ? { ...b, onError: target } : { ...b, next: target };
      if (b.type === "setvar") return { ...b, next: target };
      if (b.type === "decision") return handle === "else" ? { ...b, else: target } : { ...b, branches: b.branches.map((br) => (`b:${br.id}` === handle ? { ...br, to: target } : br)) };
      return b;
    }),
  };
}

/** Which edges the last run walked, by "<block>:<port>". */
function takenEdges(flow: Flow, trace: TraceStep[]): Set<string> {
  const taken = new Set<string>();
  if (trace.length && flow.start) taken.add(`${START}:start`);
  trace.forEach((t, i) => {
    const b = flow.blocks.find((x) => x.id === t.blockId);
    const nextId = trace[i + 1]?.blockId;
    if (!b || !nextId) return;
    if (b.type === "request") taken.add(`${b.id}:${b.next === nextId ? "next" : "error"}`);
    if (b.type === "setvar") taken.add(`${b.id}:next`);
    if (b.type === "decision" && t.type === "decision") taken.add(`${b.id}:${t.taken === "else" || !t.taken ? "else" : `b:${t.taken}`}`);
  });
  return taken;
}

/** A new block joins the first open port of the selected block (or Start), so building a flow is just "add, add, add". */
function autoConnect(flow: Flow, from: string | null, to: string): Flow {
  if (!from) return flow;
  if (from === START) return flow.start && flow.start !== to ? flow : { ...flow, start: to };
  const b = flow.blocks.find((x) => x.id === from);
  if (!b || b.id === to) return flow;
  if (b.type === "request" || b.type === "setvar") return b.next ? flow : connect(flow, b.id, "next", to);
  if (b.type === "decision") {
    const open = b.branches.find((br) => !br.to);
    if (open) return connect(flow, b.id, `b:${open.id}`, to);
    return b.else ? flow : connect(flow, b.id, "else", to);
  }
  return flow;
}

/** "Success", then "Success 2", … among the blocks already in the flow. */
function uniqueName(flow: Flow, base: string): string {
  const used = new Set(flow.blocks.map((b) => (b.type === "request" ? b.key : b.name)));
  let n = base;
  for (let i = 2; used.has(n); i++) n = `${base}_${i}`;
  return n;
}

function Canvas({ flowId }: { flowId: string }) {
  const flow = useFlowStore((s) => s.flows.find((f) => f.id === flowId));
  const update = useFlowStore((s) => s.update);
  const rf = useReactFlow();
  const collections = useCollectionStore((s) => s.collections);
  const [selected, setSelected] = useState<string | null>(null);
  const [run, setRun] = useState<FlowRunResult | null>(null);
  const [live, setLive] = useState<TraceStep[]>([]);
  const [running, setRunning] = useState(false);
  const [panel, setPanel] = useState(false);
  const abort = useRef<AbortController | null>(null);
  const [picking, setPicking] = useState(false);
  const [finalMenu, setFinalMenu] = useState(false);
  const [lineMenu, setLineMenu] = useState<{ x: number; y: number; source: string; handle: string } | null>(null);
  const [exporting, setExporting] = useState(false);
  // Sizes the canvas measured. Nodes are rebuilt from the flow on every change, so they must carry these or they flash hidden.
  const [sizes, setSizes] = useState<Record<string, { width: number; height: number }>>({});

  const getRequest = useCallback((id: string) => findRequest(collections, id)?.request, [collections]);
  const issues = useMemo(() => (flow ? validateFlow(flow, { getRequest }) : []), [flow, getRequest]);
  const trace = running ? live : (run?.trace ?? []);

  const edit = useCallback((fn: (f: Flow) => Flow) => {
    const cur = useFlowStore.getState().flows.find((f) => f.id === flowId);
    if (cur) update(fn(cur));
  }, [flowId, update]);

  const nodes = useMemo<Node[]>(() => {
    if (!flow) return [];
    const stateOf = new Map<string, RunState>();
    for (const t of trace) stateOf.set(t.blockId, t.type === "request" ? (t.error ? "error" : "visited") : t.type === "final" ? (t.outcome === "success" ? "ok" : "fail") : "visited");
    const bad = new Set(issues.filter((i) => i.level === "error" && i.blockId).map((i) => i.blockId));
    const start: Node<StartData> = { id: START, type: "start", position: flow.startPos ?? { x: 0, y: 80 }, data: { pos: flow.startPos ?? { x: 0, y: 80 }, connected: !!flow.start }, selected: selected === START, deletable: false, measured: sizes[START] };
    return [
      start,
      ...flow.blocks.map((b): Node<BlockData> => ({
        id: b.id,
        type: b.type,
        position: b.pos,
        selected: selected === b.id,
        measured: sizes[b.id],
        data: { block: b, state: stateOf.get(b.id), invalid: bad.has(b.id), linkedName: b.type === "request" && b.source.kind === "linked" ? getRequest(b.source.requestId)?.name : undefined },
      })),
    ];
  }, [flow, trace, issues, selected, getRequest, sizes]);

  const edges = useMemo(() => (flow ? edgesOf(flow, takenEdges(flow, trace)) : []), [flow, trace]);

  const onNodesChange = useCallback(
    (set: NodeChange[] | { toArray: () => NodeChange[] }) => {
      const changes = Array.isArray(set) ? set : set.toArray();
      const moves = changes.filter((c) => c.type === "position" && c.position);
      if (moves.length)
        edit((f) => {
          let next = f;
          for (const c of moves) {
            if (c.type !== "position" || !c.position) continue;
            const pos = c.position;
            next = c.id === START ? { ...next, startPos: pos } : { ...next, blocks: next.blocks.map((b) => (b.id === c.id ? { ...b, pos } : b)) };
          }
          return next;
        });
      const dims = changes.flatMap((c) => (c.type === "dimensions" && c.dimensions ? [[c.id, c.dimensions] as const] : []));
      if (dims.length) setSizes((m) => ({ ...m, ...Object.fromEntries(dims) }));
      for (const c of changes) if (c.type === "select" && c.selected) setSelected(c.id);
    },
    [edit],
  );

  const onConnect = useCallback((c: Connection) => c.source && c.sourceHandle && c.target && edit((f) => connect(f, c.source!, c.sourceHandle!, c.target)), [edit]);

  const addBlock = (make: (flow: Flow, pos: { x: number; y: number }) => FlowBlock) => {
    const cur = useFlowStore.getState().flows.find((f) => f.id === flowId)!;
    // Lay blocks out left to right so a new one never lands on top of another.
    const pos = { x: cur.blocks.length ? Math.max(...cur.blocks.map((x) => x.pos.x)) + 300 : 220, y: 60 };
    const b = make(cur, pos);
    update(autoConnect({ ...cur, blocks: [...cur.blocks, b], start: cur.start ?? (b.type === "final" ? null : b.id) }, selected, b.id));
    setSelected(b.id);
    // Bring the whole flow, including the new block, into view.
    setTimeout(() => void rf.fitView({ padding: 0.3, maxZoom: 1, duration: 250 }), 60);
  };

  const deleteBlock = (id: string) => {
    edit((f) => removeBlock(f, id));
    setSelected(null);
  };

  const doRun = async () => {
    if (!flow || running) return;
    setPanel(true);
    setRun(null);
    setLive([]);
    if (hasErrors(issues)) {
      setRun({ outcome: "error", finalId: null, message: "", outputs: {}, trace: [], error: "Fix the errors under Problems first." });
      return;
    }
    const c = new AbortController();
    abort.current = c;
    setRunning(true);
    try {
      setRun(await runFlowNow(flow, { signal: c.signal, onStep: (t) => setLive((l) => [...l, t]) }));
    } finally {
      setRunning(false);
      abort.current = null;
    }
  };

  if (!flow) return <div className="flex flex-1 items-center justify-center text-muted">This flow no longer exists.</div>;
  const block = flow.blocks.find((b) => b.id === selected);
  const errors = issues.filter((i) => i.level === "error").length;
  const warnings = issues.length - errors;
  const tb = "h-8 rounded-lg border border-line px-3 text-xs hover:bg-raised";
  const graph = { flows: useFlowStore.getState().flows, preFlowOf: (id: string) => getRequest(id)?.preFlow?.flowId };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-raised bg-panel px-3 py-2">
        <input aria-label="Flow name" value={flow.name} onChange={(e) => edit((f) => ({ ...f, name: e.target.value }))} className="h-8 w-56 rounded-lg border border-transparent bg-transparent px-2 text-sm font-semibold outline-none hover:border-line focus:border-accent" />
        <span className="mx-1 h-5 w-px bg-raised" />
        <button className={tb} onClick={() => setPicking(true)}>
          + Request
        </button>
        <button className={tb} onClick={() => addBlock((f, pos) => newDecisionBlock(uniqueName(f, "Decision"), pos))}>
          + Decision
        </button>
        <button className={tb} onClick={() => addBlock((f, pos) => newSetVarBlock(uniqueName(f, "Set_variable"), pos))}>
          + Set variable
        </button>
        <span className="relative">
          <button className={tb} aria-expanded={finalMenu} aria-haspopup="menu" onClick={() => setFinalMenu(!finalMenu)}>
            + Final ▾
          </button>
          {finalMenu && (
            <div role="menu" className="absolute top-9 left-0 z-20 w-56 rounded-lg border border-line bg-panel py-1 shadow-xl">
              {(["success", "failure"] as const).map((o) => (
                <button
                  key={o}
                  role="menuitem"
                  onClick={() => {
                    setFinalMenu(false);
                    addBlock((f, pos) => newFinalBlock(uniqueName(f, o === "success" ? "Success" : "Failure"), o, pos));
                  }}
                  className="flex w-full flex-col px-3 py-1.5 text-left hover:bg-raised"
                >
                  <span className={o === "success" ? "text-ok" : "text-danger"}>{o === "success" ? "Success" : "Failure"}</span>
                  <span className="text-[11px] text-muted">{o === "success" ? "The flow worked. A request that runs it goes on." : "The flow failed. A request that runs it stops."}</span>
                </button>
              ))}
            </div>
          )}
        </span>
        <span className="ml-auto flex items-center gap-2">
          <button onClick={() => setPanel(true)} className="text-xs" aria-label="Show problems">
            {errors > 0 && <span className="text-danger">{errors} error{errors > 1 ? "s" : ""}</span>}
            {errors > 0 && warnings > 0 && " · "}
            {warnings > 0 && <span className="text-warn">{warnings} warning{warnings > 1 ? "s" : ""}</span>}
            {issues.length === 0 && <span className="text-ok">Ready</span>}
          </button>
          <button onClick={() => setExporting(true)} className={tb}>
            Export
          </button>
          {running ? (
            <button onClick={() => abort.current?.abort()} className="h-8 rounded-lg bg-danger/20 px-4 text-xs font-semibold text-danger">
              Stop
            </button>
          ) : (
            <button onClick={doRun} className="h-8 rounded-lg bg-accent px-4 text-xs font-semibold text-black">
              ▶ Run
            </button>
          )}
        </span>
      </div>
      <div className="flex min-h-0 flex-1">
        <div className="relative min-w-0 flex-1" aria-label="Flow canvas">
          <ReactFlow
            nodes={nodes}
            edges={edges}
            nodeTypes={nodeTypes}
            // Click or right-click a line to get its "Remove connection" menu.
            onEdgeClick={(e, edge) => setLineMenu({ x: e.clientX, y: e.clientY, source: edge.source, handle: edge.sourceHandle ?? "" })}
            onEdgeContextMenu={(e, edge) => {
              e.preventDefault();
              setLineMenu({ x: e.clientX, y: e.clientY, source: edge.source, handle: edge.sourceHandle ?? "" });
            }}
            onNodesChange={onNodesChange}
            onConnect={onConnect}
            onNodeClick={(_, n) => setSelected(n.id)}
            onPaneClick={() => {
              setSelected(null);
              setFinalMenu(false);
              setLineMenu(null);
            }}
            onNodesDelete={(ns) => ns.forEach((n) => n.id !== START && deleteBlock(n.id))}
            onEdgesDelete={(es) => es.forEach((e) => e.sourceHandle && edit((f) => connect(f, e.source, e.sourceHandle!, null)))}
            isValidConnection={(c) => c.source !== c.target}
            deleteKeyCode={["Delete", "Backspace"]}
            fitView
            connectionRadius={48}
            fitViewOptions={{ maxZoom: 1, padding: 0.3 }}
            minZoom={0.3}
            proOptions={{ hideAttribution: true }}
          >
            <Background variant={BackgroundVariant.Dots} gap={20} size={1.2} color="#3a3f49" />
            <Controls showInteractive={false} />
          </ReactFlow>
          {flow.blocks.length === 0 && (
            <div className="pointer-events-none absolute inset-x-0 top-1/3 flex justify-center">
              <p className="max-w-sm rounded-xl border border-raised bg-panel/90 p-4 text-center text-muted">
                Click <b className="text-fg">+ Request</b> and pick a saved request: it joins Start automatically. Each new block attaches to the one you selected, or drag from a pulsing dot to connect by hand. Add a <b className="text-fg">Decision</b> to branch on the response, and end every path with a <b className="text-fg">Final</b>.
              </p>
            </div>
          )}
        </div>
        {selected === START && <StartInspector flow={flow} onChange={(start) => edit((f) => ({ ...f, start }))} />}
        {block && <FlowInspector flow={flow} block={block} onChange={(b) => edit((f) => ({ ...f, blocks: f.blocks.map((x) => (x.id === b.id ? b : x)) }))} onDelete={() => deleteBlock(block.id)} />}
      </div>
      {lineMenu && (
        <>
          <div className="fixed inset-0 z-30" onMouseDown={() => setLineMenu(null)} onContextMenu={(e) => { e.preventDefault(); setLineMenu(null); }} />
          <div role="menu" style={{ left: lineMenu.x, top: lineMenu.y }} className="fixed z-40 w-44 rounded-lg border border-line bg-panel py-1 shadow-xl">
            <button
              role="menuitem"
              autoFocus
              onClick={() => {
                edit((f) => connect(f, lineMenu.source, lineMenu.handle, null));
                setLineMenu(null);
              }}
              className="flex w-full items-center px-3 py-1.5 text-left text-danger hover:bg-raised"
            >
              Remove connection
            </button>
          </div>
        </>
      )}
      {exporting && <ExportFlowDialog flowId={flow.id} onClose={() => setExporting(false)} />}
      {picking && (
        <RequestPickerDialog
          title="Add a request"
          blocked={(r) => {
            const ok = canLinkRequest(graph, flow.id, r.id);
            return ok.ok ? null : ok.reason;
          }}
          onPick={(r) => {
            setPicking(false);
            addBlock((f, pos) => ({ ...newRequestBlock(uniqueKey(f, r.name), pos), source: { kind: "linked", requestId: r.id, runOwnPreFlow: false } }));
          }}
          onClose={() => setPicking(false)}
        />
      )}
      {panel && <FlowTrace issues={issues} run={running ? { outcome: "error", finalId: null, message: "", outputs: {}, trace: live, error: null } : run} running={running} onSelect={setSelected} onClose={() => setPanel(false)} />}
    </div>
  );
}

export default function FlowEditor({ flowId }: { flowId: string }) {
  return (
    <ReactFlowProvider>
      <div className="relative flex min-h-0 flex-1 flex-col" key={flowId}>
        <Canvas flowId={flowId} />
      </div>
    </ReactFlowProvider>
  );
}


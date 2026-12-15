import { Handle, Position, type NodeProps } from "@xyflow/react";
import { describeCondition } from "../../lib/flowConditions";
import type { FlowBlock, Pos } from "../../lib/flowTypes";

export type RunState = "ok" | "fail" | "error" | "visited";
export interface BlockData extends Record<string, unknown> {
  block: FlowBlock;
  state?: RunState;
  /** Name of the saved request, for linked blocks. */
  linkedName?: string;
  invalid?: boolean;
}
export interface StartData extends Record<string, unknown> {
  pos: Pos;
  connected: boolean;
}

/** Connected ports are solid; a port with nothing attached is hollow and pulses, so it is clear where to drag from. */
const dot = (color: string, connected = true): React.CSSProperties => ({ width: 16, height: 16, background: connected ? color : "var(--color-panel)", border: `2px solid ${connected ? "var(--color-panel)" : color}`, color });
const STATE_RING: Record<RunState, string> = { ok: "ring-2 ring-ok", fail: "ring-2 ring-danger", error: "ring-2 ring-danger", visited: "ring-2 ring-accent" };

function Shell({ selected, state, invalid, accent, children, width = "w-60" }: { selected?: boolean; state?: RunState; invalid?: boolean; accent: string; children: React.ReactNode; width?: string }) {
  return (
    <div className={`${width} rounded-xl border bg-panel text-xs shadow-lg ${selected ? "border-accent" : invalid ? "border-danger/70" : "border-line"} ${state ? STATE_RING[state] : ""}`} style={{ borderTopColor: selected ? undefined : accent, borderTopWidth: 3 }}>
      {children}
    </div>
  );
}

const Tag = ({ children, color }: { children: React.ReactNode; color: string }) => (
  <span className="rounded px-1.5 py-0.5 text-[10px] font-semibold tracking-wide uppercase" style={{ background: `${color}22`, color }}>
    {children}
  </span>
);

function Port({ label, id, color, hint, connected }: { label: string; id: string; color: string; hint?: string; connected: boolean }) {
  return (
    <div className="relative flex min-h-6 items-center justify-end gap-2 px-3 py-0.5">
      <span className="min-w-0 flex-1 truncate text-muted">{hint}</span>
      <span className="shrink-0 font-medium" style={{ color }}>
        {label}
      </span>
      <Handle type="source" position={Position.Right} id={id} className={connected ? "" : "rm-open"} title={connected ? "Drag to connect somewhere else" : `Drag from here to another block to connect “${label}”`} style={dot(color, connected)} />
    </div>
  );
}

export function RequestNode({ data, selected }: NodeProps) {
  const { block, state, linkedName, invalid } = data as BlockData;
  if (block.type !== "request") return null;
  const inline = block.source.kind === "inline" ? block.source.request : null;
  return (
    <Shell selected={selected} state={state} invalid={invalid} accent="#60a5fa">
      <Handle type="target" position={Position.Left} id="in" style={dot("#9aa1ac")} />
      <div className="flex items-center gap-2 px-3 pt-2 pb-1">
        <Tag color="#60a5fa">Request</Tag>
        <span className="truncate font-mono font-semibold">{block.key}</span>
      </div>
      <div className="truncate px-3 pb-2 font-mono text-[11px] text-muted">
        {inline ? `${inline.method} ${inline.url || "(no URL yet)"}` : linkedName ? `↗ ${linkedName}` : "↗ (deleted request)"}
      </div>
      <div className="border-t border-raised py-1">
        <Port label="Done" id="next" color="#4ade80" hint="got a response" connected={!!block.next} />
        <Port label="Failed" id="error" color="#f87171" hint="no response" connected={!!block.onError} />
      </div>
    </Shell>
  );
}

export function DecisionNode({ data, selected }: NodeProps) {
  const { block, state, invalid } = data as BlockData;
  if (block.type !== "decision") return null;
  return (
    <Shell selected={selected} state={state} invalid={invalid} accent="#fbbf24" width="w-64">
      <Handle type="target" position={Position.Left} id="in" style={dot("#9aa1ac")} />
      <div className="flex items-center gap-2 px-3 pt-2 pb-1">
        <Tag color="#fbbf24">Decision</Tag>
        <span className="truncate font-semibold">{block.name}</span>
      </div>
      <div className="border-t border-raised py-1">
        {block.branches.map((br) => (
          <Port key={br.id} connected={!!br.to} id={`b:${br.id}`} label={br.name} color="#a78bfa" hint={br.conditions[0] ? describeCondition(br.conditions[0]) + (br.conditions.length > 1 ? ` +${br.conditions.length - 1}` : "") : "no conditions"} />
        ))}
        <Port label="Else" id="else" color="#9aa1ac" hint="nothing matched" connected={!!block.else} />
      </div>
    </Shell>
  );
}

export function SetVarNode({ data, selected }: NodeProps) {
  const { block, state, invalid } = data as BlockData;
  if (block.type !== "setvar") return null;
  const names = block.assignments.filter((a) => a.key.trim()).map((a) => a.key.trim());
  return (
    <Shell selected={selected} state={state} invalid={invalid} accent="#22d3ee">
      <Handle type="target" position={Position.Left} id="in" style={dot("#9aa1ac")} />
      <div className="flex items-center gap-2 px-3 pt-2 pb-1">
        <Tag color="#22d3ee">Set variable</Tag>
        <span className="truncate font-semibold">{block.name}</span>
      </div>
      <div className="truncate px-3 pb-2 font-mono text-[11px] text-muted">{names.length ? names.join(", ") : "no variables yet"}</div>
      <div className="border-t border-raised py-1">
        <Port label="Next" id="next" color="#4ade80" hint={block.saveToEnv ? "saved to environment" : block.useInSession ? "kept for the session" : "this run only"} connected={!!block.next} />
      </div>
    </Shell>
  );
}

export function FinalNode({ data, selected }: NodeProps) {
  const { block, state, invalid } = data as BlockData;
  if (block.type !== "final") return null;
  const ok = block.outcome === "success";
  const color = ok ? "#4ade80" : "#f87171";
  return (
    <Shell selected={selected} state={state} invalid={invalid} accent={color} width="w-52">
      <Handle type="target" position={Position.Left} id="in" style={dot("#9aa1ac")} />
      <div className="flex items-center gap-2 px-3 pt-2 pb-1">
        <Tag color={color}>{ok ? "Success" : "Failure"}</Tag>
        <span className="truncate font-semibold">{block.name}</span>
      </div>
      <div className="px-3 pb-2 text-muted">{block.outputs.length ? `${block.outputs.length} output${block.outputs.length > 1 ? "s" : ""}${block.saveToEnv ? " → environment" : ""}` : "no outputs"}</div>
    </Shell>
  );
}

export function StartNode({ selected, data }: NodeProps) {
  const connected = !!(data as StartData).connected;
  return (
    <div className={`relative flex h-8 items-center rounded-full border bg-accent/15 px-4 pr-6 text-xs font-semibold text-accent ${selected ? "border-accent" : "border-accent/50"}`}>
      Start
      <Handle type="source" position={Position.Right} id="start" className={connected ? "" : "rm-open"} title="Drag from here to the first block" style={dot("#a78bfa", connected)} />
    </div>
  );
}

export const nodeTypes = { request: RequestNode, decision: DecisionNode, setvar: SetVarNode, final: FinalNode, start: StartNode };

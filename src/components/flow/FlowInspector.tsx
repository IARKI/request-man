import { NO_VALUE_OPS, type Branch, type CondOp, type Condition, type CondSource, type DecisionBlock, type FinalBlock, type Flow, type FlowBlock, type RequestBlock } from "../../lib/flowTypes";
import { OP_TEXT } from "../../lib/flowConditions";
import { canLinkRequest } from "../../lib/flowDeps";
import { newBranch, newCondition } from "../../lib/flowModel";
import type { Body, BodyType, Method, RequestItem } from "../../lib/types";
import { useCollectionStore } from "../../store/collectionStore";
import { useEnvStore } from "../../store/envStore";
import { useFlowStore } from "../../store/flowStore";
import { allRequests } from "../FlowsPanel";
import KeyValueEditor from "../KeyValueEditor";
import MethodSelect from "../MethodSelect";
import VarInput from "../VarInput";
import Dialog from "../Dialog";
import Icon from "../Icon";
import { useState } from "react";

const input = "h-8 w-full rounded-md border border-line bg-bg px-2 text-xs outline-none focus:border-accent";
const mono = `${input} font-mono`;
const label = "mb-1 block text-[11px] tracking-wide text-muted uppercase";
const small = "h-6 rounded px-2 text-xs text-muted hover:bg-raised hover:text-fg";

const Field = ({ title, children, hint }: { title: string; children: React.ReactNode; hint?: string }) => (
  <label className="block">
    <span className={label}>{title}</span>
    {children}
    {hint && <span className="mt-1 block text-[11px] text-muted">{hint}</span>}
  </label>
);

function Section({ title, children, action }: { title: string; children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <section className="border-t border-raised px-4 py-3">
      <div className="mb-2 flex items-center justify-between">
        <h3 className="text-[11px] font-semibold tracking-wide text-muted uppercase">{title}</h3>
        {action}
      </div>
      <div className="flex flex-col gap-3">{children}</div>
    </section>
  );
}

export default function FlowInspector({ flow, block, onChange, onDelete }: { flow: Flow; block: FlowBlock; onChange: (b: FlowBlock) => void; onDelete: () => void }) {
  return (
    <aside aria-label="Block settings" className="flex w-80 shrink-0 flex-col overflow-y-auto border-l border-raised bg-panel">
      <div className="flex items-center justify-between px-4 py-3">
        <h2 className="font-semibold capitalize">{block.type === "final" ? "Final block" : `${block.type} block`}</h2>
        <span className="flex gap-1.5">
          {block.type !== "final" && <ConnectionsButton flow={flow} block={block} onChange={onChange} />}
          <button aria-label="Delete block" title="Delete block" onClick={onDelete} className="flex h-8 w-8 items-center justify-center rounded-md border border-danger/50 bg-danger/15 text-danger hover:bg-danger/25">
            <Icon name="trash" size={15} />
          </button>
        </span>
      </div>
      {block.type === "request" && <RequestInspector flow={flow} block={block} onChange={onChange} />}
      {block.type === "decision" && <DecisionInspector flow={flow} block={block} onChange={onChange} />}
      {block.type === "final" && <FinalInspector block={block} onChange={onChange} />}
    </aside>
  );
}

/* --------------------------------- request --------------------------------- */

function RequestInspector({ flow, block, onChange }: { flow: Flow; block: RequestBlock; onChange: (b: RequestBlock) => void }) {
  const collections = useCollectionStore((s) => s.collections);
  const flows = useFlowStore((s) => s.flows);
  const envCollections = useEnvStore((s) => s.collections);
  const saved = allRequests(collections);
  const linked = block.source.kind === "linked" ? block.source : null;
  const linkedReq = linked ? saved.find((r) => r.request.id === linked.requestId)?.request : undefined;
  const inline = block.source.kind === "inline" ? block.source.request : null;
  const setInline = (p: Partial<RequestItem>) => inline && onChange({ ...block, source: { kind: "inline", request: { ...inline, ...p } } });
  const graph = { flows: flows.map((f) => (f.id === flow.id ? flow : f)), preFlowOf: (id: string) => saved.find((r) => r.request.id === id)?.request.preFlow?.flowId };
  const envIds = block.env.mode === "choose" ? block.env.envIds : [];

  return (
    <>
      <Section title="Step">
        <Field title="Name" hint={`Later blocks read it as {{steps.${block.key}.status}} or {{steps.${block.key}.body.field}}.`}>
          <input aria-label="Step name" value={block.key} onChange={(e) => onChange({ ...block, key: e.target.value })} className={mono} />
        </Field>
        <Field title="Request">
          <div role="radiogroup" aria-label="Request source" className="flex rounded-lg bg-bg p-0.5">
            {(["inline", "linked"] as const).map((k) => (
              <button
                key={k}
                role="radio"
                aria-checked={block.source.kind === k}
                onClick={() => {
                  if (block.source.kind === k) return;
                  if (k === "linked") onChange({ ...block, source: { kind: "linked", requestId: "", runOwnPreFlow: false } });
                  else onChange({ ...block, source: { kind: "inline", request: { id: crypto.randomUUID(), name: block.key, method: "GET", url: "", params: [], headers: [], body: { type: "none", content: "", fields: [] }, auth: { type: "none" } } } });
                }}
                className={`flex-1 rounded-md py-1 text-xs ${block.source.kind === k ? "bg-raised text-fg" : "text-muted"}`}
              >
                {k === "inline" ? "Build here" : "Saved request"}
              </button>
            ))}
          </div>
        </Field>
      </Section>

      {inline && (
        <Section title="Request">
          <div className="flex gap-2">
            <MethodSelect value={inline.method} onChange={(m: Method) => setInline({ method: m })} />
            <VarInput aria-label="URL" placeholder="https://api.example.com/login" value={inline.url} onChange={(url) => setInline({ url })} className={`${mono} min-w-0 flex-1`} />
          </div>
          <div>
            <span className={label}>Headers</span>
            <KeyValueEditor rows={inline.headers} onChange={(headers) => setInline({ headers })} keyPlaceholder="Header" />
          </div>
          <Field title="Body">
            <select aria-label="Body type" value={inline.body.type} onChange={(e) => setInline({ body: { ...inline.body, type: e.target.value as BodyType } as Body })} className={input}>
              {(["none", "json", "text", "xml"] as const).map((t) => (
                <option key={t} value={t}>
                  {t === "none" ? "No body" : t.toUpperCase()}
                </option>
              ))}
            </select>
          </Field>
          {["json", "text", "xml"].includes(inline.body.type) && (
            <textarea aria-label="Body" spellCheck={false} rows={7} value={inline.body.content} onChange={(e) => setInline({ body: { ...inline.body, content: e.target.value } })} className="w-full rounded-md border border-line bg-bg p-2 font-mono text-xs outline-none focus:border-accent" placeholder={'{ "user": "{{user}}" }'} />
          )}
          <p className="text-[11px] text-muted">Authorization, scripts and form bodies: build them as a saved request and link it instead.</p>
        </Section>
      )}

      {linked && (
        <Section title="Saved request">
          <Field title="Use">
            <select aria-label="Saved request" value={linked.requestId} onChange={(e) => onChange({ ...block, source: { ...linked, requestId: e.target.value } })} className={input}>
              <option value="">Choose a request…</option>
              {saved.map(({ request, path }) => {
                const ok = canLinkRequest(graph, flow.id, request.id);
                return (
                  <option key={request.id} value={request.id} disabled={!ok.ok && request.id !== linked.requestId}>
                    {path} / {request.name}
                    {!ok.ok ? " (uses this flow)" : ""}
                  </option>
                );
              })}
            </select>
          </Field>
          {linked.requestId && !linkedReq && <p className="text-danger">This request was deleted. Choose another.</p>}
          {linkedReq && (
            <>
              <p className="font-mono text-[11px] text-muted">
                {linkedReq.method} {linkedReq.url || "(no URL)"}
              </p>
              <label className={`flex items-start gap-2 ${linkedReq.preFlow ? "" : "opacity-50"}`}>
                <input type="checkbox" disabled={!linkedReq.preFlow} checked={linked.runOwnPreFlow && !!linkedReq.preFlow} onChange={(e) => onChange({ ...block, source: { ...linked, runOwnPreFlow: e.target.checked } })} className="mt-0.5 accent-[#a78bfa]" />
                <span>
                  Run this request’s own flow first
                  <span className="block text-[11px] text-muted">{linkedReq.preFlow ? `It runs “${flows.find((f) => f.id === linkedReq.preFlow?.flowId)?.name ?? "a deleted flow"}” before it is sent. Off by default.` : "This request has no flow of its own."}</span>
                </span>
              </label>
            </>
          )}
        </Section>
      )}

      <Section title="Environments">
        <div role="radiogroup" aria-label="Environments" className="flex rounded-lg bg-bg p-0.5">
          {(["inherit", "choose"] as const).map((m) => (
            <button key={m} role="radio" aria-checked={block.env.mode === m} onClick={() => onChange({ ...block, env: m === "inherit" ? { mode: "inherit" } : { mode: "choose", envIds } })} className={`flex-1 rounded-md py-1 text-xs ${block.env.mode === m ? "bg-raised text-fg" : "text-muted"}`}>
              {m === "inherit" ? "Use selected" : "Choose for this step"}
            </button>
          ))}
        </div>
        {block.env.mode === "choose" &&
          (envCollections.length === 0 ? (
            <p className="text-muted">No environments yet.</p>
          ) : (
            envCollections.map((c) => (
              <fieldset key={c.id} className="flex flex-col gap-1">
                <legend className={label}>{c.name}</legend>
                {c.environments.map((e) => (
                  <label key={e.id} className="flex items-center gap-2">
                    <input type={c.mode === "one" ? "radio" : "checkbox"} name={`env-${c.id}`} checked={envIds.includes(e.id)} onChange={() => onChange({ ...block, env: { mode: "choose", envIds: c.mode === "one" ? [...envIds.filter((i) => !c.environments.some((x) => x.id === i)), e.id] : envIds.includes(e.id) ? envIds.filter((i) => i !== e.id) : [...envIds, e.id] } })} className="accent-[#a78bfa]" />
                    <span className="h-2 w-2 rounded-full" style={{ background: e.color }} />
                    {e.name}
                  </label>
                ))}
              </fieldset>
            ))
          ))}
      </Section>
    </>
  );
}

/* --------------------------------- decision -------------------------------- */

const KINDS: { id: CondSource["kind"]; text: string }[] = [
  { id: "status", text: "Status code" },
  { id: "body", text: "Body field" },
  { id: "header", text: "Header" },
  { id: "time", text: "Response time (ms)" },
  { id: "variable", text: "Variable" },
  { id: "expression", text: "JavaScript expression" },
];
const OPS = Object.keys(OP_TEXT) as CondOp[];
const OP_LABEL: Record<CondOp, string> = { exists: "exists", notExists: "does not exist", isEmpty: "is empty", equals: "equals", notEquals: "does not equal", contains: "contains", startsWith: "starts with", endsWith: "ends with", matches: "matches pattern", lt: "is less than", lte: "is at most", gt: "is greater than", gte: "is at least", inRange: "is in range", oneOf: "is one of", isNumber: "is a number", isText: "is text", isTrue: "is true", isFalse: "is false" };

function sourceOfKind(kind: CondSource["kind"], old: CondSource): CondSource {
  const step = "step" in old ? old.step : undefined;
  switch (kind) {
    case "status":
    case "time":
      return { kind, step };
    case "header":
      return { kind, name: "", step };
    case "body":
      return { kind, path: "", step };
    case "variable":
      return { kind, name: "" };
    case "expression":
      return { kind, code: "" };
  }
}

function ConditionRow({ c, steps, onChange, onRemove }: { c: Condition; steps: string[]; onChange: (c: Condition) => void; onRemove: () => void }) {
  const s = c.source;
  return (
    <div className="flex flex-col gap-1.5 rounded-lg border border-raised bg-bg/50 p-2">
      <div className="flex gap-1.5">
        <select aria-label="Check" value={s.kind} onChange={(e) => onChange({ ...c, source: sourceOfKind(e.target.value as CondSource["kind"], s) })} className={`${input} flex-1`}>
          {KINDS.map((k) => (
            <option key={k.id} value={k.id}>
              {k.text}
            </option>
          ))}
        </select>
        <button aria-label="Remove condition" onClick={onRemove} className={small}>
          ×
        </button>
      </div>
      {"step" in s && (
        <select aria-label="Response of" value={s.step ?? ""} onChange={(e) => onChange({ ...c, source: { ...s, step: e.target.value || undefined } as CondSource })} className={input}>
          <option value="">of the previous request</option>
          {steps.map((k) => (
            <option key={k} value={k}>
              of “{k}”
            </option>
          ))}
        </select>
      )}
      {s.kind === "header" && <input aria-label="Header name" placeholder="Header name" value={s.name} onChange={(e) => onChange({ ...c, source: { ...s, name: e.target.value } })} className={mono} />}
      {s.kind === "body" && <input aria-label="Body path" placeholder="data.token  or  items.0.id" value={s.path} onChange={(e) => onChange({ ...c, source: { ...s, path: e.target.value } })} className={mono} />}
      {s.kind === "variable" && <input aria-label="Variable name" placeholder="variable name" value={s.name} onChange={(e) => onChange({ ...c, source: { ...s, name: e.target.value } })} className={mono} />}
      {s.kind === "expression" ? (
        <textarea aria-label="Expression" spellCheck={false} rows={3} placeholder={'rm.flow.steps.login.json.role === "admin"'} value={s.code} onChange={(e) => onChange({ ...c, source: { ...s, code: e.target.value } })} className="w-full rounded-md border border-line bg-bg p-2 font-mono text-xs outline-none focus:border-accent" />
      ) : (
        <>
          <select aria-label="Operator" value={c.op} onChange={(e) => onChange({ ...c, op: e.target.value as CondOp })} className={input}>
            {OPS.map((o) => (
              <option key={o} value={o}>
                {OP_LABEL[o]}
              </option>
            ))}
          </select>
          {!NO_VALUE_OPS.includes(c.op) && <VarInput aria-label="Value" placeholder={c.op === "inRange" ? "200-299" : c.op === "oneOf" ? "401, 403" : "value"} value={c.value} onChange={(value) => onChange({ ...c, value })} className={mono} />}
        </>
      )}
    </div>
  );
}

function DecisionInspector({ flow, block, onChange }: { flow: Flow; block: DecisionBlock; onChange: (b: DecisionBlock) => void }) {
  const steps = flow.blocks.filter((b): b is RequestBlock => b.type === "request").map((b) => b.key);
  const setBranch = (id: string, p: Partial<Branch>) => onChange({ ...block, branches: block.branches.map((b) => (b.id === id ? { ...b, ...p } : b)) });
  const move = (i: number, d: number) => {
    const next = [...block.branches];
    [next[i], next[i + d]] = [next[i + d], next[i]];
    onChange({ ...block, branches: next });
  };
  return (
    <>
      <Section title="Decision">
        <Field title="Name">
          <input aria-label="Decision name" value={block.name} onChange={(e) => onChange({ ...block, name: e.target.value })} className={input} />
        </Field>
        <p className="text-[11px] text-muted">Branches are checked from the top. The first one that matches is taken; if none match, the flow follows Else.</p>
      </Section>
      {block.branches.map((br, i) => (
        <Section
          key={br.id}
          title={`Branch ${i + 1}`}
          action={
            <span className="flex gap-0.5">
              <button aria-label="Move branch up" disabled={i === 0} onClick={() => move(i, -1)} className={`${small} disabled:opacity-30`}>
                ↑
              </button>
              <button aria-label="Move branch down" disabled={i === block.branches.length - 1} onClick={() => move(i, 1)} className={`${small} disabled:opacity-30`}>
                ↓
              </button>
              <button aria-label={`Remove ${br.name}`} onClick={() => onChange({ ...block, branches: block.branches.filter((b) => b.id !== br.id) })} className={`${small} text-danger hover:text-danger`}>
                Remove
              </button>
            </span>
          }
        >
          <input aria-label="Branch name" value={br.name} onChange={(e) => setBranch(br.id, { name: e.target.value })} className={input} />
          {br.conditions.length > 1 && (
            <select aria-label="Match" value={br.match} onChange={(e) => setBranch(br.id, { match: e.target.value as "all" | "any" })} className={input}>
              <option value="all">Take this branch when ALL conditions are true</option>
              <option value="any">Take this branch when ANY condition is true</option>
            </select>
          )}
          {br.conditions.map((c) => (
            <ConditionRow key={c.id} c={c} steps={steps} onChange={(n) => setBranch(br.id, { conditions: br.conditions.map((x) => (x.id === c.id ? n : x)) })} onRemove={() => setBranch(br.id, { conditions: br.conditions.filter((x) => x.id !== c.id) })} />
          ))}
          <button onClick={() => setBranch(br.id, { conditions: [...br.conditions, newCondition()] })} className={`${small} self-start`}>
            + Add condition
          </button>
        </Section>
      ))}
      <div className="border-t border-raised px-4 py-3">
        <button onClick={() => onChange({ ...block, branches: [...block.branches, newBranch(`Branch ${block.branches.length + 1}`)] })} className="h-8 w-full rounded-lg border border-line text-xs hover:bg-raised">
          + Add branch
        </button>
      </div>
    </>
  );
}

/* ---------------------------------- final ---------------------------------- */

function FinalInspector({ block, onChange }: { block: FinalBlock; onChange: (b: FinalBlock) => void }) {
  const setOut = (i: number, p: Partial<{ key: string; value: string }>) => onChange({ ...block, outputs: block.outputs.map((o, j) => (j === i ? { ...o, ...p } : o)) });
  return (
    <>
      <Section title="Result">
        <Field title="Name">
          <input aria-label="Final name" value={block.name} onChange={(e) => onChange({ ...block, name: e.target.value })} className={input} />
        </Field>
        <div role="radiogroup" aria-label="Outcome" className="flex rounded-lg bg-bg p-0.5">
          {(["success", "failure"] as const).map((o) => (
            <button key={o} role="radio" aria-checked={block.outcome === o} onClick={() => onChange({ ...block, outcome: o })} className={`flex-1 rounded-md py-1 text-xs capitalize ${block.outcome === o ? (o === "success" ? "bg-ok/20 text-ok" : "bg-danger/20 text-danger") : "text-muted"}`}>
              {o}
            </button>
          ))}
        </div>
        <Field title="Message" hint="A failure stops a request that runs this flow first.">
          <VarInput aria-label="Message" placeholder="Signed in as {{steps.login.body.user}}" value={block.message} onChange={(message) => onChange({ ...block, message })} className={input} />
        </Field>
      </Section>
      <Section title="Output variables" action={<button onClick={() => onChange({ ...block, outputs: [...block.outputs, { key: "", value: "" }] })} className={small}>+ Add</button>}>
        {block.outputs.length === 0 && <p className="text-muted">Outputs become variables, for example a token for the next request.</p>}
        {block.outputs.map((o, i) => (
          <div key={i} className="flex items-center gap-1.5">
            <input aria-label="Variable name" placeholder="token" value={o.key} onChange={(e) => setOut(i, { key: e.target.value })} className={`${mono} w-24 shrink-0`} />
            <VarInput aria-label="Variable value" placeholder="{{steps.login.body.token}}" value={o.value} onChange={(value) => setOut(i, { value })} className={mono} />
            <button aria-label="Remove output" onClick={() => onChange({ ...block, outputs: block.outputs.filter((_, j) => j !== i) })} className={small}>
              ×
            </button>
          </div>
        ))}
        {block.outputs.length > 0 && (
          <>
            <label className="flex items-start gap-2">
              <input type="checkbox" checked={block.useInSession} onChange={(e) => onChange({ ...block, useInSession: e.target.checked })} className="mt-0.5 accent-[#a78bfa]" />
              <span>
                Use as variables until the app closes
                <span className="block text-[11px] text-muted">Same as variables set by scripts.</span>
              </span>
            </label>
            <label className="flex items-start gap-2">
              <input type="checkbox" checked={block.saveToEnv} onChange={(e) => onChange({ ...block, saveToEnv: e.target.checked })} className="mt-0.5 accent-[#a78bfa]" />
              <span>
                Also save into the selected environment
                <span className="block text-[11px] text-muted">Written to the highest-priority selected environment, so it is kept on disk.</span>
              </span>
            </label>
          </>
        )}
      </Section>
    </>
  );
}

/* ------------------------------- connections ------------------------------- */

const iconBtn = "flex h-8 w-8 items-center justify-center rounded-md border border-line text-fg hover:bg-raised";

/** Icon button that opens the connections dialog for a block. */
function ConnectionsButton({ flow, block, onChange }: { flow: Flow; block: FlowBlock; onChange: (b: FlowBlock) => void }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button aria-label="Connections" title="Connections" onClick={() => setOpen(true)} className={iconBtn}>
        <Icon name="link" size={15} />
      </button>
      {open && (
        <Dialog label="Connections" onClose={() => setOpen(false)} width={420}>
          <ConnectionsBody flow={flow} block={block} onChange={onChange} onClose={() => setOpen(false)} />
        </Dialog>
      )}
    </>
  );
}

function DialogShell({ title, intro, children, onClose }: { title: string; intro: string; children: React.ReactNode; onClose: () => void }) {
  return (
    <div className="flex flex-col gap-3 p-5">
      <h2 className="text-base font-semibold">{title}</h2>
      <p className="text-[11px] text-muted">{intro}</p>
      {children}
      <button onClick={onClose} className="mt-1 h-9 self-end rounded-lg bg-accent px-4 text-xs font-semibold text-black">
        Done
      </button>
    </div>
  );
}

/** Every outgoing port of a block as a "go to" picker: the same thing as dragging a line, reachable without a mouse. */
function ConnectionsBody({ flow, block, onChange, onClose }: { flow: Flow; block: FlowBlock; onChange: (b: FlowBlock) => void; onClose: () => void }) {
  const others = flow.blocks.filter((b) => b.id !== block.id);
  const nameOf = (b: FlowBlock) => (b.type === "request" ? b.key : b.name);
  const ports: { label: string; value: string | null; set: (to: string | null) => FlowBlock }[] =
    block.type === "request"
      ? [
          { label: "When it gets a response → go to", value: block.next, set: (to) => ({ ...block, next: to }) },
          { label: "If the request fails → go to", value: block.onError, set: (to) => ({ ...block, onError: to }) },
        ]
      : block.type === "decision"
        ? [
            ...block.branches.map((br) => ({ label: `${br.name} → go to`, value: br.to, set: (to: string | null) => ({ ...block, branches: block.branches.map((x) => (x.id === br.id ? { ...x, to } : x)) }) as FlowBlock })),
            { label: "Else → go to", value: block.else, set: (to) => ({ ...block, else: to }) },
          ]
        : [];
  return (
    <DialogShell title="Connections" intro="Choose where the flow goes next. This is the same as dragging a line from a dot on the block’s right edge." onClose={onClose}>
      {ports.map((p) => (
        <Field key={p.label} title={p.label}>
          <select aria-label={p.label} value={p.value ?? ""} onChange={(e) => onChange(p.set(e.target.value || null))} className={`${input} ${p.value ? "" : "border-warn/60"}`}>
            <option value="">Not connected</option>
            {others.map((b) => (
              <option key={b.id} value={b.id}>
                {nameOf(b)}
              </option>
            ))}
          </select>
        </Field>
      ))}
    </DialogShell>
  );
}

export function StartInspector({ flow, onChange }: { flow: Flow; onChange: (start: string | null) => void }) {
  const [open, setOpen] = useState(false);
  return (
    <aside aria-label="Start settings" className="flex w-80 shrink-0 flex-col overflow-y-auto border-l border-raised bg-panel">
      <div className="flex items-center justify-between px-4 py-3">
        <h2 className="font-semibold">Start</h2>
        <button aria-label="Connections" title="Connections" onClick={() => setOpen(true)} className={iconBtn}>
          <Icon name="link" size={15} />
        </button>
      </div>
      <p className="px-4 text-[11px] text-muted">Where the flow begins. Drag from the dot on Start to a block, or use Connections.</p>
      {open && (
        <Dialog label="Connections" onClose={() => setOpen(false)} width={420}>
          <DialogShell title="Connections" intro="Choose the first block of the flow." onClose={() => setOpen(false)}>
            <Field title="First block">
              <select aria-label="First block" value={flow.start ?? ""} onChange={(e) => onChange(e.target.value || null)} className={`${input} ${flow.start ? "" : "border-warn/60"}`}>
                <option value="">Not connected</option>
                {flow.blocks.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.type === "request" ? b.key : b.name}
                  </option>
                ))}
              </select>
            </Field>
          </DialogShell>
        </Dialog>
      )}
    </aside>
  );
}

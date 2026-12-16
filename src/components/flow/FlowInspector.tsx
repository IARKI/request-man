import { NO_VALUE_OPS, type Branch, type CondOp, type Condition, type CondSource, type DecisionBlock, type FinalBlock, type Flow, type FlowBlock, type RequestBlock, type SetVarBlock } from "../../lib/flowTypes";
import { OP_TEXT } from "../../lib/flowConditions";
import { canLinkRequest } from "../../lib/flowDeps";
import { newBranch, newCondition, sanitizeStepName } from "../../lib/flowModel";
import { useCollectionStore } from "../../store/collectionStore";
import { useEnvStore } from "../../store/envStore";
import { useFlowStore } from "../../store/flowStore";
import { allRequests } from "../FlowsPanel";
import VarInput, { type FlowRefs } from "../VarInput";
import RequestPickerDialog from "./RequestPickerDialog";
import Dialog from "../Dialog";
import Icon from "../Icon";
import { useState } from "react";
import { envForVariable } from "../../lib/scriptApply";

const input = "h-8 w-full rounded-md border border-line bg-bg px-2 text-xs outline-none focus:border-accent";
const mono = `${input} font-mono`;
const label = "mb-1 block text-[11px] tracking-wide text-muted uppercase";
const small = "h-6 rounded px-2 text-xs text-muted hover:bg-raised hover:text-fg";

/** Steps and block-set variables a flow's fields can refer to. */
export function flowRefsOf(flow: Flow): FlowRefs {
  return {
    steps: flow.blocks.filter((b): b is RequestBlock => b.type === "request").map((b) => b.key),
    vars: flow.blocks.flatMap((b) => (b.type === "setvar" ? b.assignments.filter((a) => a.key.trim()).map((a) => ({ name: a.key.trim(), by: b.name })) : [])),
  };
}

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
        <h2 className="font-semibold capitalize">{block.type === "final" ? "Final block" : block.type === "setvar" ? "Set variable block" : `${block.type} block`}</h2>
        <span className="flex gap-1.5">
          {block.type !== "final" && <ConnectionsButton flow={flow} block={block} onChange={onChange} />}
          <button aria-label="Delete block" title="Delete block" onClick={onDelete} className="flex h-8 w-8 items-center justify-center rounded-md border border-danger/50 bg-danger/15 text-danger hover:bg-danger/25">
            <Icon name="trash" size={15} />
          </button>
        </span>
      </div>
      {block.type === "request" && <RequestInspector flow={flow} block={block} onChange={onChange} />}
      {block.type === "decision" && <DecisionInspector flow={flow} block={block} onChange={onChange} />}
      {block.type === "setvar" && <SetVarInspector flow={flow} block={block} onChange={onChange} />}
      {block.type === "final" && <FinalInspector flow={flow} block={block} onChange={onChange} />}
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
  const [picking, setPicking] = useState(false);
  const graph = { flows: flows.map((f) => (f.id === flow.id ? flow : f)), preFlowOf: (id: string) => saved.find((r) => r.request.id === id)?.request.preFlow?.flowId };
  const envIds = block.env.mode === "choose" ? block.env.envIds : [];

  return (
    <>
      <Section title="Step">
        <Field title="Name" hint={`Letters, numbers, _ and - only. Later blocks read it as {{steps.${block.key}.status}} or {{steps.${block.key}.body.field}}.`}>
          <input aria-label="Step name" value={block.key} title="Letters, numbers, _ and - only" onChange={(e) => onChange({ ...block, key: sanitizeStepName(e.target.value) })} className={mono} />
        </Field>
      </Section>

      <Section title="Request">
        {linkedReq ? (
          <div className="rounded-lg border border-raised bg-bg/50 p-2.5">
            <div className="font-medium">{linkedReq.name}</div>
            <div className="mt-0.5 truncate font-mono text-[11px] text-muted">
              {linkedReq.method} {linkedReq.url || "(no URL)"}
            </div>
          </div>
        ) : (
          <p className="text-danger">{linked && linked.requestId ? "This request was deleted. Choose another." : "This block holds a request built inside the flow, which is no longer supported. Choose a saved request instead."}</p>
        )}
        <button onClick={() => setPicking(true)} className="h-8 self-start rounded-lg border border-line px-3 text-xs hover:bg-raised">
          {linkedReq ? "Change request" : "Choose request"}
        </button>
        {linkedReq && (
          <label className={`flex items-start gap-2 ${linkedReq.preFlow ? "" : "opacity-50"}`}>
            <input type="checkbox" disabled={!linkedReq.preFlow} checked={!!linked?.runOwnPreFlow && !!linkedReq.preFlow} onChange={(e) => linked && onChange({ ...block, source: { ...linked, runOwnPreFlow: e.target.checked } })} className="mt-0.5 accent-[#a78bfa]" />
            <span>
              Run this request’s own flow first
              <span className="block text-[11px] text-muted">{linkedReq.preFlow ? `It runs “${flows.find((f) => f.id === linkedReq.preFlow?.flowId)?.name ?? "a deleted flow"}” before it is sent. Off by default.` : "This request has no flow of its own."}</span>
            </span>
          </label>
        )}
        {picking && (
          <RequestPickerDialog
            title="Change request"
            currentId={linked?.requestId}
            blocked={(r) => {
              const ok = canLinkRequest(graph, flow.id, r.id);
              return ok.ok ? null : ok.reason;
            }}
            onPick={(r) => {
              setPicking(false);
              onChange({ ...block, source: { kind: "linked", requestId: r.id, runOwnPreFlow: false } });
            }}
            onClose={() => setPicking(false)}
          />
        )}
      </Section>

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

function ConditionRow({ c, steps, refs, onChange, onRemove }: { c: Condition; steps: string[]; refs: FlowRefs; onChange: (c: Condition) => void; onRemove: () => void }) {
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
          {!NO_VALUE_OPS.includes(c.op) && <VarInput flowRefs={refs} aria-label="Value" placeholder={c.op === "inRange" ? "200-299" : c.op === "oneOf" ? "401, 403" : "value"} value={c.value} onChange={(value) => onChange({ ...c, value })} className={mono} />}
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
          <input aria-label="Decision name" title="Letters, numbers, _ and - only" value={block.name} onChange={(e) => onChange({ ...block, name: sanitizeStepName(e.target.value) })} className={input} />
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
            <ConditionRow key={c.id} c={c} steps={steps} refs={flowRefsOf(flow)} onChange={(n) => setBranch(br.id, { conditions: br.conditions.map((x) => (x.id === c.id ? n : x)) })} onRemove={() => setBranch(br.id, { conditions: br.conditions.filter((x) => x.id !== c.id) })} />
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

/* --------------------------------- env target --------------------------------- */

/** Info button that opens a short explanation of how the environment is chosen. */
function WhereInfo() {
  const [open, setOpen] = useState(false);
  return (
    <span className="relative inline-flex">
      <button type="button" aria-label="How the environment is chosen" aria-expanded={open} onClick={() => setOpen(!open)} onBlur={() => setOpen(false)} className="flex h-5 w-5 items-center justify-center rounded text-muted hover:bg-raised hover:text-fg">
        <Icon name="info" size={13} />
      </button>
      {open && (
        <span role="tooltip" className="absolute top-6 right-0 z-30 w-64 rounded-lg border border-line bg-panel p-2.5 text-[11px] leading-snug font-normal tracking-normal text-fg normal-case shadow-2xl">
          Each variable is saved into one selected environment. If one or more selected environments already have a variable with this name, the last of them (highest priority) is updated. If none has it, it is added to the last selected environment. Nothing is saved when no environment is selected.
        </span>
      )}
    </span>
  );
}

/** Says which environment a variable will be written to, given what is selected now. */
function EnvTarget({ name }: { name: string }) {
  const collections = useEnvStore((s) => s.collections);
  const selected = useEnvStore((s) => s.selected);
  const key = name.trim();
  if (!key) return null;
  const env = envForVariable(collections, selected, key);
  const owner = env ? collections.find((c) => c.environments.some((e) => e.id === env.id)) : undefined;
  const exists = !!env && env.variables.some((v) => v.key === key);
  return (
    <p className="flex items-center gap-1 text-[11px] text-muted">
      {env ? (
        <>
          <span>{exists ? "Updates in" : "Added to"}</span>
          <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: env.color }} />
          <span className="truncate font-medium text-fg">
            {owner ? `${owner.name} / ` : ""}
            {env.name}
          </span>
        </>
      ) : (
        <span className="text-warn">Not saved: no environment is selected.</span>
      )}
      <span className="ml-auto">
        <WhereInfo />
      </span>
    </p>
  );
}

/* --------------------------------- set variable --------------------------------- */

function SetVarInspector({ flow, block, onChange }: { flow: Flow; block: SetVarBlock; onChange: (b: SetVarBlock) => void }) {
  const set = (i: number, p: Partial<{ key: string; value: string }>) => onChange({ ...block, assignments: block.assignments.map((a, j) => (j === i ? { ...a, ...p } : a)) });
  return (
    <>
      <Section title="Set variable">
        <Field title="Name">
          <input aria-label="Block name" title="Letters, numbers, _ and - only" value={block.name} onChange={(e) => onChange({ ...block, name: sanitizeStepName(e.target.value) })} className={input} />
        </Field>
        <p className="text-[11px] text-muted">The blocks after this one can use these as {"{{name}}"}.</p>
      </Section>
      <Section title="Variables" action={<button onClick={() => onChange({ ...block, assignments: [...block.assignments, { key: "", value: "" }] })} className={small}>+ Add</button>}>
        {block.assignments.map((a, i) => (
          <div key={i} className="flex flex-col gap-1.5 rounded-lg border border-raised bg-bg/50 p-2">
            <div className="flex items-center gap-1.5">
              <input aria-label="Variable name" placeholder="name, e.g. token" value={a.key} onChange={(e) => set(i, { key: e.target.value })} className={`${mono} min-w-0 flex-1`} />
              <button aria-label="Remove variable" onClick={() => onChange({ ...block, assignments: block.assignments.filter((_, j) => j !== i) })} className={small}>
                ×
              </button>
            </div>
            <div className="flex">
              <VarInput flowRefs={flowRefsOf(flow)} aria-label="Variable value" placeholder="{{steps.login.body.token}}" value={a.value} onChange={(value) => set(i, { value })} className={mono} />
            </div>
            {block.saveToEnv && <EnvTarget name={a.key} />}
          </div>
        ))}
      </Section>
      <Section title="Where to keep them">
        <label className="flex items-start gap-2">
          <input type="checkbox" checked={block.saveToEnv} onChange={(e) => onChange({ ...block, saveToEnv: e.target.checked })} className="mt-0.5 accent-[#a78bfa]" />
          <span>
            Set environment variable
            <span className="block text-[11px] text-muted">Kept on disk. Updates the selected environment that already has the variable, else adds it to the last selected one.</span>
          </span>
        </label>
        <label className="flex items-start gap-2">
          <input type="checkbox" checked={block.useInSession} onChange={(e) => onChange({ ...block, useInSession: e.target.checked })} className="mt-0.5 accent-[#a78bfa]" />
          <span>
            Keep as variables until the app closes
            <span className="block text-[11px] text-muted">Same as variables set by scripts. Used for variables not saved to an environment: those are read from their environment instead, so switching environments switches them. Off: only this run sees them.</span>
          </span>
        </label>
      </Section>
    </>
  );
}

/* ---------------------------------- final ---------------------------------- */

function FinalInspector({ flow, block, onChange }: { flow: Flow; block: FinalBlock; onChange: (b: FinalBlock) => void }) {
  const setOut = (i: number, p: Partial<{ key: string; value: string }>) => onChange({ ...block, outputs: block.outputs.map((o, j) => (j === i ? { ...o, ...p } : o)) });
  return (
    <>
      <Section title="Result">
        <Field title="Name">
          <input aria-label="Final name" title="Letters, numbers, _ and - only" value={block.name} onChange={(e) => onChange({ ...block, name: sanitizeStepName(e.target.value) })} className={input} />
        </Field>
        <div role="radiogroup" aria-label="Outcome" className="flex rounded-lg bg-bg p-0.5">
          {(["success", "failure"] as const).map((o) => (
            <button key={o} role="radio" aria-checked={block.outcome === o} onClick={() => onChange({ ...block, outcome: o })} className={`flex-1 rounded-md py-1 text-xs capitalize ${block.outcome === o ? (o === "success" ? "bg-ok/20 text-ok" : "bg-danger/20 text-danger") : "text-muted"}`}>
              {o}
            </button>
          ))}
        </div>
        <Field title="Message" hint="A failure stops a request that runs this flow first.">
          <VarInput flowRefs={flowRefsOf(flow)} aria-label="Message" placeholder="Signed in as {{steps.login.body.user}}" value={block.message} onChange={(message) => onChange({ ...block, message })} className={input} />
        </Field>
      </Section>
      <Section title="Output variables" action={<button onClick={() => onChange({ ...block, outputs: [...block.outputs, { key: "", value: "" }] })} className={small}>+ Add</button>}>
        {block.outputs.length === 0 && <p className="text-muted">Outputs become variables, for example a token for the next request.</p>}
        {block.outputs.map((o, i) => (
          <div key={i} className="flex flex-col gap-1.5 rounded-lg border border-raised bg-bg/50 p-2">
            <div className="flex items-center gap-1.5">
              <input aria-label="Variable name" placeholder="name, e.g. token" value={o.key} onChange={(e) => setOut(i, { key: e.target.value })} className={`${mono} min-w-0 flex-1`} />
              <button aria-label="Remove output" onClick={() => onChange({ ...block, outputs: block.outputs.filter((_, j) => j !== i) })} className={small}>
                ×
              </button>
            </div>
            <div className="flex">
              <VarInput flowRefs={flowRefsOf(flow)} aria-label="Variable value" placeholder="{{steps.login.body.token}}" value={o.value} onChange={(value) => setOut(i, { value })} className={mono} />
            </div>
            {block.saveToEnv && <EnvTarget name={o.key} />}
          </div>
        ))}
        {block.outputs.length > 0 && (
          <>
            <label className="flex items-start gap-2">
              <input type="checkbox" checked={block.saveToEnv} onChange={(e) => onChange({ ...block, saveToEnv: e.target.checked })} className="mt-0.5 accent-[#a78bfa]" />
              <span>
                Set environment variable
                <span className="block text-[11px] text-muted">Kept on disk. Updates the selected environment that already has the variable, else adds it to the last selected one.</span>
              </span>
            </label>
            <label className="flex items-start gap-2">
              <input type="checkbox" checked={block.useInSession} onChange={(e) => onChange({ ...block, useInSession: e.target.checked })} className="mt-0.5 accent-[#a78bfa]" />
              <span>
                Use as variables until the app closes
                <span className="block text-[11px] text-muted">Same as variables set by scripts. Used for variables not saved to an environment.</span>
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
    block.type === "setvar"
      ? [{ label: "Then → go to", value: block.next, set: (to) => ({ ...block, next: to }) }]
      : block.type === "request"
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
          <span className="flex items-center gap-1.5">
            <select aria-label={p.label} value={p.value ?? ""} onChange={(e) => onChange(p.set(e.target.value || null))} className={`${input} ${p.value ? "" : "border-warn/60"}`}>
              <option value="">Not connected</option>
              {others.map((b) => (
                <option key={b.id} value={b.id}>
                  {nameOf(b)}
                </option>
              ))}
            </select>
            <button type="button" aria-label={`Delete connection: ${p.label}`} title="Delete connection" disabled={!p.value} onClick={(e) => { e.preventDefault(); onChange(p.set(null)); }} className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-danger/50 bg-danger/15 text-danger enabled:hover:bg-danger/25 disabled:opacity-30">
              <Icon name="trash" size={14} />
            </button>
          </span>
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
              <span className="flex items-center gap-1.5">
                <select aria-label="First block" value={flow.start ?? ""} onChange={(e) => onChange(e.target.value || null)} className={`${input} ${flow.start ? "" : "border-warn/60"}`}>
                  <option value="">Not connected</option>
                  {flow.blocks.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.type === "request" ? b.key : b.name}
                    </option>
                  ))}
                </select>
                <button type="button" aria-label="Delete connection" title="Delete connection" disabled={!flow.start} onClick={(e) => { e.preventDefault(); onChange(null); }} className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-danger/50 bg-danger/15 text-danger enabled:hover:bg-danger/25 disabled:opacity-30">
                  <Icon name="trash" size={14} />
                </button>
              </span>
            </Field>
          </DialogShell>
        </Dialog>
      )}
    </aside>
  );
}

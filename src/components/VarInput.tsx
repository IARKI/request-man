import { useEffect, useRef, useState } from "react";
import { DYNAMIC_VARIABLES, dynamicSample } from "../lib/dynamic";
import { useResolvedVars } from "../lib/useVars";

interface Option {
  name: string;
  detail: string;
  from: string;
  color: string;
}

const VAR = /\{\{\s*(\$?[\w.-]+)\s*\}\}/g;

/** What a flow offers on top of environment variables: its request steps and the variables its blocks set. */
export interface FlowRefs {
  steps: string[];
  vars: { name: string; by: string }[];
}

const STEP_FIELDS: [string, string][] = [
  ["status", "status code"],
  ["ok", "true for 2xx"],
  ["time", "response time, ms"],
  ["size", "size, bytes"],
  ["body", "whole body as text"],
  ["body.", "a field of the JSON body"],
  ["header.", "a response header"],
];
const FLOW_COLOR = "#a78bfa";

/** Completions for "steps.…" and "prev.…" while typing inside {{ }}. */
export function flowOptions(query: string, refs: FlowRefs): Option[] {
  const q = query.toLowerCase();
  const out: Option[] = [];
  const fields = (base: string, who: string) => STEP_FIELDS.forEach(([f, d]) => out.push({ name: `${base}.${f}`, detail: `${d} of ${who}`, from: "Flow step", color: FLOW_COLOR }));
  const stepM = /^steps\.([\w-]+)\.([\w.-]*)$/.exec(query);
  if (stepM && refs.steps.includes(stepM[1])) fields(`steps.${stepM[1]}`, `“${stepM[1]}”`);
  else if (/^prev\.[\w.-]*$/.test(query)) fields("prev", "the previous request");
  else {
    for (const k of refs.steps) out.push({ name: `steps.${k}.`, detail: `response of “${k}”`, from: "Flow step", color: FLOW_COLOR });
    if (refs.steps.length) out.push({ name: "prev.", detail: "response of the previous request", from: "Flow step", color: FLOW_COLOR });
    for (const v of refs.vars) out.push({ name: v.name, detail: `set by “${v.by}”`, from: "Flow variable", color: FLOW_COLOR });
  }
  return out.filter((o) => o.name.toLowerCase().startsWith(q) && o.name.toLowerCase() !== q);
}

/** Is `name` a reference this flow can fill in? */
export function flowKnows(name: string, refs?: FlowRefs): boolean {
  if (!refs) return false;
  if (refs.vars.some((v) => v.name === name)) return true;
  const m = /^(?:steps\.([\w-]+)|prev)\.\S+$/.exec(name);
  return !!m && (m[1] === undefined ? refs.steps.length > 0 : refs.steps.includes(m[1]));
}

interface Tip {
  x: number;
  y: number;
  name: string;
}

/**
 * A text input that colours {{variables}}: blue when defined, red when not. Hovering one shows its
 * current value. The coloured text is drawn in a layer behind a transparent input, so typing,
 * selection and the caret stay native.
 */
export default function VarInput({
  value,
  onChange,
  className = "",
  mirrorClassName = "",
  flowRefs,
  ...rest
}: {
  value: string;
  onChange: (v: string) => void;
  /** Classes for the input box itself (size, border, padding, font). */
  className?: string;
  mirrorClassName?: string;
  /** Inside a flow: also complete and recognise {{steps.…}}, {{prev.…}} and variables set by blocks. */
  flowRefs?: FlowRefs;
} & Omit<React.InputHTMLAttributes<HTMLInputElement>, "value" | "onChange" | "className">) {
  const vars = useResolvedVars();
  const back = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLInputElement>(null);
  const [tip, setTip] = useState<Tip | null>(null);
  const [caret, setCaret] = useState(0);
  const [focused, setFocused] = useState(false);
  const [active, setActive] = useState(0);
  const [dismissed, setDismissed] = useState<number | null>(null);

  // Is the caret inside an unfinished "{{name"? Then offer the variables that start with what is typed.
  const open = /\{\{\s*([\w.$-]*)$/.exec(value.slice(0, caret));
  const query = open ? open[1] : "";
  const start = open ? caret - open[0].length : -1;
  const options: Option[] = open
    ? [
        ...(flowRefs ? flowOptions(query, flowRefs) : []),
        ...vars.map((v) => ({ name: v.key, detail: v.secret ? "•••••••• (secret)" : v.value, from: v.from.environment, color: v.from.color })),
        ...DYNAMIC_VARIABLES.map((n) => ({ name: n, detail: dynamicSample(n), from: "Generated", color: "#9aa1ac" })),
      ]
        .filter((o) => o.name.toLowerCase().startsWith(query.toLowerCase()) && o.name !== query)
        .slice(0, flowRefs ? 12 : 8)
    : [];
  const showList = focused && options.length > 0 && dismissed !== start;
  const [pos, setPos] = useState({ x: 0, y: 0 });

  useEffect(() => {
    if (!showList || !field.current) return;
    const el = field.current;
    const cs = getComputedStyle(el);
    const ctx = document.createElement("canvas").getContext("2d")!;
    ctx.font = `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
    const r = el.getBoundingClientRect();
    const x = r.left + parseFloat(cs.paddingLeft) + ctx.measureText(value.slice(0, start)).width - el.scrollLeft;
    setPos({ x: Math.min(Math.max(r.left, x), window.innerWidth - 360), y: r.bottom + 4 });
    setActive(0);
  }, [showList, start, query]); // eslint-disable-line react-hooks/exhaustive-deps

  const accept = (o: Option) => {
    const after = value.slice(caret);
    const tail = /^\s*\}\}/.exec(after);
    const next = value.slice(0, start) + `{{${o.name}}}` + after.slice(tail ? tail[0].length : 0);
    // A name ending in "." is unfinished: leave the caret before the closing braces to keep typing.
    const at = start + o.name.length + (o.name.endsWith(".") ? 2 : 4);
    onChange(next);
    setDismissed(null);
    requestAnimationFrame(() => {
      field.current?.setSelectionRange(at, at);
      setCaret(at);
    });
  };
  const known = new Map(vars.map((v) => [v.key, v]));

  const parts: React.ReactNode[] = [];
  let last = 0;
  for (const m of value.matchAll(VAR)) {
    const i = m.index ?? 0;
    parts.push(value.slice(last, i));
    const ok = known.has(m[1]) || DYNAMIC_VARIABLES.includes(m[1]) || flowKnows(m[1], flowRefs);
    parts.push(
      <span key={i} data-var={m[1]} className={ok ? "text-info" : "text-danger"}>
        {m[0]}
      </span>,
    );
    last = i + m[0].length;
  }
  parts.push(value.slice(last));

  const sync = (e: React.SyntheticEvent<HTMLInputElement>) => {
    if (back.current) back.current.scrollLeft = e.currentTarget.scrollLeft;
  };

  // The input sits on top, so find the variable underneath the pointer in the layer behind it.
  const onMove = (e: React.MouseEvent) => {
    const el = document.elementsFromPoint(e.clientX, e.clientY).find((n) => n instanceof HTMLElement && n.dataset.var !== undefined) as HTMLElement | undefined;
    if (!el) return setTip(null);
    const r = el.getBoundingClientRect();
    setTip((t) => (t && t.name === el.dataset.var && t.x === r.left ? t : { x: r.left, y: r.bottom, name: el.dataset.var! }));
  };

  return (
    <div className="relative min-w-0 flex-1" onMouseMove={onMove} onMouseLeave={() => setTip(null)}>
      <div ref={back} aria-hidden="true" className={`absolute inset-0 flex items-center overflow-hidden ${className} ${mirrorClassName}`}>
        <span className="whitespace-pre">{parts}</span>
      </div>
      <input
        {...rest}
        ref={field}
        value={value}
        role="combobox"
        aria-expanded={showList}
        aria-autocomplete="list"
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        onSelect={(e) => setCaret(e.currentTarget.selectionStart ?? 0)}
        onKeyDown={(e) => {
          if (showList) {
            if (e.key === "ArrowDown" || e.key === "ArrowUp") {
              e.preventDefault();
              setActive((a) => (a + (e.key === "ArrowDown" ? 1 : options.length - 1)) % options.length);
              return;
            }
            if (e.key === "Enter" || e.key === "Tab") {
              e.preventDefault();
              accept(options[active]);
              return;
            }
            if (e.key === "Escape") {
              e.preventDefault();
              e.stopPropagation();
              setDismissed(start);
              return;
            }
          }
          rest.onKeyDown?.(e);
        }}
        onChange={(e) => {
          onChange(e.target.value);
          setCaret(e.target.selectionStart ?? e.target.value.length);
          setDismissed(null);
          sync(e);
        }}
        onScroll={sync}
        onKeyUp={sync}
        onClick={sync}
        spellCheck={false}
        className={`relative w-full text-transparent caret-fg selection:bg-accent/30 ${className}`}
        style={{ background: "transparent" }}
      />
      {tip && !showList && <VarTip tip={tip} flowRefs={flowRefs} />}
      {showList && (
        <div role="listbox" aria-label="Variables" style={{ left: pos.x, top: pos.y }} className="fixed z-[60] w-[340px] overflow-hidden rounded-xl border border-line bg-panel py-1 shadow-2xl">
          {options.map((o, i) => (
            <div
              key={o.name}
              role="option"
              aria-selected={i === active}
              onMouseDown={(e) => {
                e.preventDefault(); // keep focus in the input
                accept(o);
              }}
              onMouseEnter={() => setActive(i)}
              className={`flex items-center gap-3 px-3 py-1.5 ${i === active ? "bg-raised" : ""}`}
            >
              <span className="font-mono text-info">{o.name}</span>
              <span className="min-w-0 flex-1 truncate font-mono text-xs text-muted">{o.detail}</span>
              <span className="flex shrink-0 items-center gap-1.5 text-[11px] text-muted">
                <span className="h-2 w-2 rounded-full" style={{ background: o.color }} />
                {o.from}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function VarTip({ tip, flowRefs }: { tip: Tip; flowRefs?: FlowRefs }) {
  const vars = useResolvedVars();
  const v = vars.find((x) => x.key === tip.name);
  const dynamic = DYNAMIC_VARIABLES.includes(tip.name);
  const fromFlow = !v && !dynamic && flowKnows(tip.name, flowRefs);
  const hint = !v && !dynamic && !fromFlow && !!flowRefs && flowRefs.steps.includes(tip.name.split(".")[0]) && tip.name.includes(".");
  return (
    <div role="tooltip" style={{ left: tip.x, top: tip.y + 6 }} className="pointer-events-none fixed z-[60] max-w-sm rounded-lg border border-line bg-panel px-3 py-2 text-xs shadow-2xl">
      <div className="flex items-center gap-2 font-mono">
        <span className={v || dynamic || fromFlow ? "text-info" : "text-danger"}>{tip.name}</span>
        {v && (
          <span className="flex items-center gap-1.5 font-sans text-muted">
            <span className="h-2 w-2 rounded-full" style={{ background: v.from.color }} />
            {v.from.environment}
          </span>
        )}
      </div>
      {v ? (
        <>
          <div className="mt-1 font-mono break-all">{v.secret ? <span className="text-muted">•••••••• (secret)</span> : v.value === "" ? <span className="text-muted">(empty)</span> : v.value}</div>
          {v.overrides.length > 0 && <div className="mt-1 text-muted">Overrides {v.overrides.join(", ")}</div>}
        </>
      ) : fromFlow ? (
        <div className="mt-1 text-muted">Filled in while the flow runs, from the response of that step or from a Set variable block.</div>
      ) : dynamic ? (
        <div className="mt-1 text-muted">Generated fresh each time you send.</div>
      ) : (
        <div className="mt-1 text-danger">
          {hint ? (
            <>
              Not defined. To read a step’s response, write <span className="font-mono">{`{{steps.${tip.name}}}`}</span>.
            </>
          ) : (
            "Not defined. Select an environment that has it, or add it to the collection’s variables."
          )}
        </div>
      )}
    </div>
  );
}

import { useState } from "react";
import type { FlowRunResult, TraceStep } from "../../lib/flowTypes";
import type { Issue } from "../../lib/flowValidate";
import { detectFormat, formatBody } from "../../lib/responseFormat";
import CodeView from "../CodeView";

const TIME = (ms: number) => (ms < 1000 ? `${Math.round(ms)} ms` : `${(ms / 1000).toFixed(1)} s`);

/** Variables a block set, with where each one went. */
function Assigned({ values, savedTo, session, skipped }: { values: Record<string, string>; savedTo?: Record<string, string | null>; session?: boolean; skipped?: Record<string, string[]> }) {
  const kept = session && Object.keys(values).some((k) => !savedTo?.[k]);
  return (
    <>
      {Object.entries(values).map(([k, v]) => (
        <div key={k} className="flex flex-wrap items-baseline gap-x-2">
          <span>
            {k} = {v}
          </span>
          {savedTo && (savedTo[k] ? <span className="text-ok">→ saved in environment “{savedTo[k]}”</span> : <span className="text-warn">→ not saved: no environment is selected</span>)}
        </div>
      ))}
      {Object.entries(skipped ?? {}).map(([k, missing]) => (
        <div key={k} className="text-warn">
          {k} not set: {missing.map((m) => `{{${m}}}`).join(", ")} has no value
        </div>
      ))}
      {Object.keys(values).length > 0 && <div className="text-muted">{[kept ? "kept until the app closes" : savedTo && Object.values(savedTo).every(Boolean) ? "" : "this run only", savedTo ? "" : "not saved to an environment"].filter(Boolean).join(" · ")}</div>}
    </>
  );
}

function StepRow({ t, onSelect }: { t: TraceStep; onSelect: (id: string) => void }) {
  const [open, setOpen] = useState(false);
  const head =
    t.type === "request" ? (
      <>
        <span className="rounded bg-info/15 px-1.5 text-[10px] font-semibold text-info uppercase">Request</span>
        <span className="font-mono font-semibold">{t.key}</span>
        <span className="min-w-0 flex-1 truncate font-mono text-muted">
          {t.method} {t.url}
        </span>
        {t.error ? <span className="text-danger">failed</span> : <span className={t.status! >= 400 ? "text-warn" : "text-ok"}>{t.status}</span>}
      </>
    ) : t.type === "decision" ? (
      <>
        <span className="rounded bg-warn/15 px-1.5 text-[10px] font-semibold text-warn uppercase">Decision</span>
        <span className="font-semibold">{t.name}</span>
        <span className="min-w-0 flex-1 truncate text-muted">→ {t.taken === "else" ? "Else" : (t.branches.find((b) => b.id === t.taken)?.name ?? "nothing")}</span>
      </>
    ) : t.type === "setvar" ? (
      <>
        <span className="rounded bg-cyan-400/15 px-1.5 text-[10px] font-semibold text-cyan-400 uppercase">Set</span>
        <span className="font-semibold">{t.name}</span>
        <span className="min-w-0 flex-1 truncate text-muted">{Object.keys(t.assigned).join(", ") || "nothing"}{t.savedTo ? ` → ${[...new Set(Object.values(t.savedTo).map((e) => e ?? "no environment"))].join(", ")}` : ""}</span>
      </>
    ) : (
      <>
        <span className={`rounded px-1.5 text-[10px] font-semibold uppercase ${t.outcome === "success" ? "bg-ok/15 text-ok" : "bg-danger/15 text-danger"}`}>{t.outcome}</span>
        <span className="font-semibold">{t.name}</span>
        <span className="min-w-0 flex-1 truncate text-muted">{t.message}</span>
      </>
    );
  return (
    <li className="border-b border-raised">
      <div className="flex items-center gap-2 px-3 py-1.5">
        <button aria-expanded={open} aria-label="Details" onClick={() => setOpen(!open)} className="w-4 text-muted">
          {open ? "▾" : "▸"}
        </button>
        <button onClick={() => onSelect(t.blockId)} className="flex min-w-0 flex-1 items-center gap-2 text-left">
          {head}
        </button>
        <span className="shrink-0 text-muted">{TIME(t.durationMs)}</span>
      </div>
      {open && (
        <div className="space-y-1 px-9 pb-2 font-mono text-[11px]">
          {t.type === "request" && (t.error ? <p className="text-danger">{t.error}</p> : <StepBody body={(t.step?.body ?? "").slice(0, 2000)} />)}
          {t.type === "decision" &&
            t.branches.map((b) => (
              <div key={b.id}>
                <div className={b.matched ? "text-ok" : "text-muted"}>
                  {b.matched ? "✓" : "✗"} {b.name}
                </div>
                {b.conditions.map((c, i) => (
                  <div key={i} className="pl-4 text-muted">
                    <span className={c.passed ? "text-ok" : "text-danger"}>{c.passed ? "true" : "false"}</span> {c.text} <span className="opacity-70">(found: {c.actual})</span>
                    {c.error && <span className="text-danger"> — {c.error}</span>}
                  </div>
                ))}
              </div>
            ))}
          {t.type === "setvar" && <Assigned values={t.assigned} savedTo={t.savedTo} session={t.session} skipped={t.skipped} />}
          {t.type === "final" && <Assigned values={t.outputs} savedTo={t.savedTo} session={t.session} skipped={t.skipped} />}
        </div>
      )}
    </li>
  );
}

export default function FlowTrace({ issues, run, running, onSelect, onClose }: { issues: Issue[]; run: FlowRunResult | null; running: boolean; onSelect: (id: string) => void; onClose: () => void }) {
  const [tab, setTab] = useState<"run" | "problems">(run || running ? "run" : "problems");
  const t = (id: typeof tab, text: string) => (
    <button role="tab" aria-selected={tab === id} onClick={() => setTab(id)} className={`rounded-md px-2.5 py-1 text-xs ${tab === id ? "bg-raised text-fg" : "text-muted"}`}>
      {text}
    </button>
  );
  return (
    <section aria-label="Run and problems" className="flex h-48 shrink-0 flex-col border-t border-raised bg-panel">
      <div className="flex items-center gap-1 border-b border-raised px-2 py-1">
        <div role="tablist" className="flex gap-1">
          {t("run", "Run")}
          {t("problems", `Problems${issues.length ? ` (${issues.length})` : ""}`)}
        </div>
        <button aria-label="Close panel" onClick={onClose} className="ml-auto h-6 w-6 rounded text-muted hover:bg-raised">
          ×
        </button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto">
        {tab === "problems" &&
          (issues.length === 0 ? (
            <p className="p-3 text-ok">No problems. This flow is ready to run.</p>
          ) : (
            <ul>
              {issues.map((i, n) => (
                <li key={n} className="border-b border-raised">
                  <button disabled={!i.blockId} onClick={() => i.blockId && onSelect(i.blockId)} className="flex w-full items-start gap-2 px-3 py-1.5 text-left enabled:hover:bg-raised/50">
                    <span className={i.level === "error" ? "text-danger" : "text-warn"}>{i.level === "error" ? "Error" : "Warning"}</span>
                    <span>{i.message}</span>
                  </button>
                </li>
              ))}
            </ul>
          ))}
        {tab === "run" && (
          <>
            {!run && !running && <p className="p-3 text-muted">Press Run to try the flow. It sends real requests with the environments selected at the top.</p>}
            {run && (
              <div role="status" className={`border-b border-raised px-3 py-1.5 font-semibold ${run.outcome === "success" ? "text-ok" : "text-danger"}`}>
                {running ? "Running…" : run.outcome === "success" ? "Finished: success" : run.outcome === "failure" ? "Finished: failure" : "Could not finish"}
                {run.message && <span className="font-normal text-muted"> — {run.message}</span>}
                {run.error && <span className="font-normal"> — {run.error}</span>}
              </div>
            )}
            {running && !run && <p className="p-3 text-muted">Running…</p>}
            <ul>{run?.trace.map((s, n) => <StepRow key={n} t={s} onSelect={onSelect} />)}</ul>
          </>
        )}
      </div>
    </section>
  );
}

function StepBody({ body }: { body: string }) {
  const format = detectFormat("", body);
  return (
    <div className="max-h-40 overflow-auto rounded bg-bg p-2">
      <CodeView text={formatBody(body, format)} language={format} />
    </div>
  );
}

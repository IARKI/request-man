import { useMemo, useState } from "react";
import { buildRequest, requestTexts } from "../lib/buildRequest";
import { paramsFromUrl, urlWithParams } from "../lib/urlParams";
import { extractVariables, resolveVariables } from "../lib/resolve";
import type { RequestItem } from "../lib/types";
import { useEnvStore } from "../store/envStore";
import { findRequest, rootOf } from "../lib/tree";
import { requestSave } from "../store/actions";
import { useCollectionStore } from "../store/collectionStore";
import { isDirty, useActiveTab, useRequestStore } from "../store/requestStore";
import MethodSelect from "./MethodSelect";
import VarInput from "./VarInput";
import { useScriptVars } from "../store/scriptVarStore";
import HeadersEditor from "./HeadersEditor";
import CodeDialog from "./CodeDialog";
import AuthEditor from "./AuthEditor";
import ScriptsEditor from "./ScriptsEditor";
import RequestFlowTab from "./RequestFlowTab";
import BodyEditor from "./BodyEditor";
import KeyValueEditor from "./KeyValueEditor";

type Tab = "params" | "headers" | "body" | "auth" | "scripts" | "flow";

export default function RequestEditor() {
  const active = useActiveTab();
  const { draft, busy } = active;
  const patch = useRequestStore((s) => s.patch);
  const send = useRequestStore((s) => s.send);
  const cancel = useRequestStore((s) => s.cancel);
  const { collections, selected } = useEnvStore();
  const saved = useCollectionStore((s) => s.collections);
  const [tab, setTab] = useState<Tab>("params");
  const [justSaved, setJustSaved] = useState(false);
  const [codeOpen, setCodeOpen] = useState(false);
  const path = findRequest(saved, draft.id)?.path.map((f) => f.name).join(" / ");
  const dirty = isDirty(active);

  const save = () => {
    if (requestSave(active.id)) {
      setJustSaved(true);
      setTimeout(() => setJustSaved(false), 1200);
    }
  };

  const scriptVars = useScriptVars((s) => s.vars);
  const root = useMemo(() => rootOf(saved, draft.id), [saved, draft.id]);
  const vars = useMemo(
    () => resolveVariables(collections, selected, root ? { name: root.name, variables: root.variables ?? [] } : null, scriptVars),
    [collections, selected, root, scriptVars],
  );
  const built = useMemo(() => buildRequest(draft, vars), [draft, vars]);
  const count = (rows: RequestItem["params"]) => rows.filter((r) => r.enabled && r.key.trim()).length;

  const tabs: { id: Tab; label: string; badge: string }[] = [
    { id: "params", label: "Params", badge: count(draft.params) ? String(count(draft.params)) : "" },
    { id: "headers", label: "Headers", badge: count(draft.headers) ? String(count(draft.headers)) : "" },
    { id: "body", label: "Body", badge: draft.body.type !== "none" ? "•" : "" },
    { id: "auth", label: "Auth", badge: draft.auth.type !== "none" ? "•" : "" },
    { id: "flow", label: "Flow", badge: draft.preFlow ? "•" : "" },
    { id: "scripts", label: "Scripts", badge: draft.preScript?.trim() || draft.postScript?.trim() ? "•" : "" },
  ];

  return (
    <section className="flex min-h-0 flex-1 flex-col gap-3 p-4">
      <div className="flex items-center gap-2 text-xs text-muted">
        <span className="shrink-0">{path ?? "Unsaved"} /</span>
        <input
          aria-label="Request name"
          value={draft.name}
          onChange={(e) => patch({ name: e.target.value })}
          className="h-7 min-w-0 flex-1 rounded-md border border-transparent bg-transparent px-1.5 font-medium text-fg outline-none hover:border-raised focus:border-line"
        />
        <button onClick={() => setCodeOpen(true)} disabled={!draft.url.trim()} className="h-7 rounded-lg border border-line px-3 text-fg disabled:opacity-50">
          {"</>"} Code
        </button>
        <button onClick={save} disabled={!dirty && path !== undefined} className="h-7 rounded-lg border border-line px-3 text-fg disabled:opacity-50">
          {justSaved ? "Saved" : "Save"}
        </button>
      </div>
      <div className="flex gap-2">
        <MethodSelect value={draft.method} onChange={(method) => patch({ method })} />
        <VarInput
          aria-label="URL"
          value={draft.url}
          placeholder="{{baseUrl}}/users"
          onChange={(url) => patch({ url, params: paramsFromUrl(url, draft.params) })}
          onKeyDown={(e) => e.key === "Enter" && void send()}
          className="h-8 rounded-lg border border-raised bg-panel px-3 font-mono outline-none focus:border-accent"
        />
        {busy ? (
          <button onClick={cancel} className="h-8 w-24 rounded-lg border border-danger/60 px-5 font-semibold text-danger">
            Cancel
          </button>
        ) : (
          <button
            onClick={() => void send()}
            disabled={!draft.url.trim()}
            className="h-8 w-24 rounded-lg bg-accent px-5 font-semibold text-bg disabled:opacity-50"
          >
            Send
          </button>
        )}
      </div>

      {draft.url.trim() && built.url !== draft.url.trim() && (
        <div className="flex items-center gap-2 font-mono text-xs text-muted">
          <span className="font-sans text-[11px] tracking-wide uppercase">Resolves to</span>
          <span className={`truncate ${built.missing.length ? "text-warn" : "text-fg"}`}>{built.url}</span>
        </div>
      )}

      <div role="tablist" className="flex gap-5 border-b border-raised">
        {tabs.map((t) => (
          <button
            key={t.id}
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => setTab(t.id)}
            className={`-mb-px flex items-center gap-1.5 border-b-2 py-2 ${tab === t.id ? "border-accent text-fg" : "border-transparent text-muted"}`}
          >
            {t.label}
            {/* The dot is drawn as a shape, like the environment radio: a "•" glyph sits off-centre on some systems. */}
            {t.badge === "•" ? (
              <span className="flex h-3 w-3 translate-y-px items-center justify-center rounded-full bg-raised">
                <span className="h-1 w-1 rounded-full bg-muted" />
              </span>
            ) : (
              t.badge && <span className="rounded-full bg-raised px-1.5 text-[11px] text-muted">{t.badge}</span>
            )}
          </button>
        ))}
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto">
        {tab === "params" && <KeyValueEditor rows={draft.params} onChange={(params) => patch({ params, url: urlWithParams(draft.url, params) })} keyPlaceholder="name" />}
        {tab === "headers" && <HeadersEditor rows={draft.headers} onChange={(headers) => patch({ headers })} built={built} />}
        {tab === "body" && <BodyEditor />}
        {tab === "auth" && <AuthEditor />}
        {tab === "scripts" && <ScriptsEditor />}
        {tab === "flow" && <RequestFlowTab />}
      </div>
      {codeOpen && (
        <CodeDialog
          built={built}
          raw={buildRequest(draft, [])}
          secrets={[...new Set(requestTexts(draft).flatMap(extractVariables))].filter((n) => vars.some((v) => v.key === n && v.secret))}
          onClose={() => setCodeOpen(false)}
        />
      )}
    </section>
  );
}

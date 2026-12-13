import { useMemo, useState } from "react";
import { contentType, countMatches, parseSetCookies } from "../lib/cookies";
import { formatBytes, prettyJson } from "../lib/format";
import { CANCELLED } from "../lib/ipc";
import { useActiveTab } from "../store/requestStore";
import JsonView from "./JsonView";

type Tab = "body" | "preview" | "headers" | "cookies" | "raw" | "console";
const HIGHLIGHT_LIMIT = 200_000;

export default function ResponseViewer() {
  const { response, error, busy, script } = useActiveTab();
  const [tab, setTab] = useState<Tab>("body");
  const [copied, setCopied] = useState(false);
  const [query, setQuery] = useState("");

  const view = useMemo(() => {
    if (!response) return null;
    const type = contentType(response.headers);
    const pretty = response.isBinary ? "" : prettyJson(response.body);
    const isImage = response.isBinary && type.startsWith("image/") && !!response.bodyBase64;
    return {
      type,
      pretty,
      isJson: !response.isBinary && (pretty !== response.body || /^\s*[[{]/.test(response.body)),
      isHtml: type === "text/html" && !response.isBinary,
      isImage,
      cookies: parseSetCookies(response.headers),
    };
  }, [response]);

  const shown = tab === "raw" ? (response?.body ?? "") : (view?.pretty ?? "");
  const matches = countMatches(shown, query);
  const tabs: Tab[] = ["body", ...(view?.isHtml || view?.isImage ? (["preview"] as const) : []), "headers", "cookies", "raw", ...(script.logs.length || script.error ? (["console"] as const) : [])];
  const current: Tab = tabs.includes(tab) ? tab : "body";

  const copy = async () => {
    if (!response) return;
    await navigator.clipboard.writeText(shown || response.body);
    setCopied(true);
    setTimeout(() => setCopied(false), 1200);
  };

  const label = (t: Tab) => (t === "headers" ? `Headers (${response?.headers.length ?? 0})` : t === "cookies" ? `Cookies (${view?.cookies.length ?? 0})` : t === "console" ? `Console${script.error ? " ⚠" : ""}` : t);

  return (
    <section className="flex min-h-0 flex-1 flex-col gap-2 border-t border-raised bg-panel px-4 py-3">
      {error === CANCELLED && <div className="m-auto text-muted">Request cancelled.</div>}
      {error && error !== CANCELLED && (
        <div role="alert" className="rounded-lg border border-danger/40 bg-danger/10 px-3 py-2 text-danger">
          {error}
        </div>
      )}
      {!response && !error && <div className="m-auto text-muted">{busy ? "Sending…" : "Send a request to see the response here."}</div>}
      {response && view && (
        <>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <span className="font-semibold text-muted">Response</span>
            <span className={`font-semibold ${response.status < 400 ? "text-ok" : "text-danger"}`}>
              {response.status} {response.statusText}
            </span>
            <span className="text-muted">{response.timeMs} ms</span>
            <span className="text-muted">{formatBytes(response.sizeBytes)}</span>
            <div role="tablist" className="ml-auto flex gap-1 rounded-lg bg-bg p-1">
              {tabs.map((t) => (
                <button key={t} role="tab" aria-selected={current === t} onClick={() => setTab(t)} className={`rounded-md px-3 py-0.5 text-xs capitalize ${current === t ? "bg-raised text-fg" : "text-muted"}`}>
                  {label(t)}
                </button>
              ))}
            </div>
            {(current === "body" || current === "raw") && !response.isBinary && (
              <>
                <input
                  aria-label="Search in response"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search"
                  className="h-7 w-32 rounded-lg border border-line bg-bg px-2 text-xs outline-none focus:border-accent"
                />
                {query && <span className="text-xs text-muted">{matches} match{matches === 1 ? "" : "es"}</span>}
              </>
            )}
            {(current === "body" || current === "raw") && !response.isBinary && (
              <button onClick={() => void copy()} className="h-7 rounded-lg border border-line px-3 text-xs">
                {copied ? "Copied" : "Copy"}
              </button>
            )}
          </div>

          {response.truncated && (
            <div className="rounded-lg border border-warn/40 bg-warn/10 px-3 py-1.5 text-xs text-warn">
              {response.isBinary ? `This ${formatBytes(response.sizeBytes)} binary response is too large to show.` : `Large response: only the first 5 MB is shown (of ${formatBytes(response.sizeBytes)}).`}
            </div>
          )}

          <div className="min-h-0 flex-1 overflow-auto rounded-lg border border-raised bg-bg p-3">
            {current === "console" ? (
              <div className="flex flex-col gap-1 font-mono text-xs">
                {script.error && <div role="alert" className="text-danger">{script.error}</div>}
                {script.logs.map((l, i) => (
                  <div key={i} className="break-words whitespace-pre-wrap">{l}</div>
                ))}
              </div>
            ) : current === "headers" ? (
              <table className="w-full text-left font-mono text-xs">
                <tbody>
                  {response.headers.map(([k, v], i) => (
                    <tr key={i} className="border-b border-raised last:border-0">
                      <td className="py-1.5 pr-6 align-top whitespace-nowrap text-[#38bdf8]">{k}</td>
                      <td className="py-1.5 break-all">{v}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : current === "cookies" ? (
              view.cookies.length === 0 ? (
                <span className="text-muted">This response set no cookies.</span>
              ) : (
                <table className="w-full text-left font-mono text-xs">
                  <tbody>
                    {view.cookies.map((c, i) => (
                      <tr key={i} className="border-b border-raised last:border-0">
                        <td className="py-1.5 pr-6 align-top whitespace-nowrap text-[#38bdf8]">{c.name}</td>
                        <td className="py-1.5 pr-6 align-top break-all">{c.value}</td>
                        <td className="py-1.5 align-top text-muted">{c.attrs}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )
            ) : current === "preview" ? (
              view.isImage ? (
                <img alt="Response preview" src={`data:${view.type};base64,${response.bodyBase64}`} className="max-w-full" />
              ) : (
                // Sandboxed with no permissions: the page cannot run scripts or reach the app.
                <iframe title="HTML preview" sandbox="" srcDoc={response.body} className="h-full min-h-64 w-full rounded bg-white" />
              )
            ) : response.isBinary ? (
              <span className="text-muted">
                Binary response{view.type ? ` (${view.type})` : ""}, {formatBytes(response.sizeBytes)}. {view.isImage ? "See the Preview tab." : "It cannot be shown as text."}
              </span>
            ) : (
              <pre className="font-mono text-xs leading-relaxed break-words whitespace-pre-wrap">
                {response.body === "" ? (
                  <span className="text-muted">Empty response body</span>
                ) : query ? (
                  <Highlighted text={shown} query={query} />
                ) : current === "body" && view.isJson && response.body.length < HIGHLIGHT_LIMIT ? (
                  <JsonView text={view.pretty} />
                ) : (
                  shown
                )}
              </pre>
            )}
          </div>
        </>
      )}
    </section>
  );
}

function Highlighted({ text, query }: { text: string; query: string }) {
  const parts: React.ReactNode[] = [];
  const t = text.toLowerCase();
  const q = query.toLowerCase();
  let from = 0;
  for (let i = t.indexOf(q); i !== -1 && parts.length < 2000; i = t.indexOf(q, from)) {
    parts.push(text.slice(from, i), <mark key={i} className="rounded bg-accent/40 text-fg">{text.slice(i, i + q.length)}</mark>);
    from = i + q.length;
  }
  parts.push(text.slice(from));
  return <>{parts}</>;
}

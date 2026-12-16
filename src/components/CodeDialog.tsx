import { useMemo, useState } from "react";
import type { BuiltRequest } from "../lib/buildRequest";
import { generate, LANGS } from "../lib/codegen";
import { TOKEN_CLASS } from "../lib/highlight";
import { METHOD_TEXT, shortMethod } from "./Sidebar";
import Dialog from "./Dialog";

const KEY = "requestman:code-lang";
const TOKEN = /("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*')|(\/\/.*|#.*)$|\b(import|package|const|var|new|await|return|use|using|require|func|from)\b/g;

/** A light highlighter: strings, comments and a few keywords. Good enough to scan code by eye. */
function Line({ text }: { text: string }) {
  const parts: React.ReactNode[] = [];
  let last = 0;
  for (const m of text.matchAll(TOKEN)) {
    const i = m.index ?? 0;
    parts.push(text.slice(last, i));
    const cls = TOKEN_CLASS[m[1] ? "string" : m[2] ? "comment" : "keyword"];
    parts.push(
      <span key={i} className={cls}>
        {m[0]}
      </span>,
    );
    last = i + m[0].length;
  }
  parts.push(text.slice(last));
  return <>{parts}</>;
}

export default function CodeDialog({ built, raw, secrets, onClose }: { built: BuiltRequest; raw: BuiltRequest; secrets: string[]; onClose: () => void }) {
  const [lang, setLang] = useState(() => localStorage.getItem(KEY) ?? "curl");
  const [keepNames, setKeepNames] = useState(false);
  const [filter, setFilter] = useState("");
  const [copied, setCopied] = useState(false);
  const source = keepNames ? raw : built;
  const code = useMemo(() => generate(lang, source), [lang, source]);
  const current = LANGS.find((l) => l.id === lang) ?? LANGS[0];
  const shown = LANGS.filter((l) => `${l.group} ${l.label}`.toLowerCase().includes(filter.trim().toLowerCase()));
  const groups = [...new Set(shown.map((l) => l.group))];

  const pick = (id: string) => {
    setLang(id);
    localStorage.setItem(KEY, id);
  };
  const copy = async () => {
    await navigator.clipboard.writeText(code);
    setCopied(true);
    setTimeout(() => setCopied(false), 1200);
  };

  return (
    <Dialog label="Generate code" onClose={onClose} width={900}>
      <div className="flex items-center gap-3 border-b border-raised px-5 py-4">
        <div className="text-base font-semibold">Generate code</div>
        <div className="flex h-7 min-w-0 flex-1 items-center gap-2 rounded-full border border-raised bg-bg px-3 font-mono text-[11px] text-muted">
          <span className={`font-semibold ${METHOD_TEXT[built.method] ?? ""}`}>{shortMethod(built.method)}</span>
          <span className="truncate">{built.url}</span>
        </div>
        <button aria-label="Close" onClick={onClose} className="flex h-7 w-7 items-center justify-center rounded text-lg text-muted hover:bg-raised">
          ×
        </button>
      </div>

      <div className="flex gap-5 px-5 py-4">
        <div className="flex w-56 shrink-0 flex-col gap-3">
          <input
            aria-label="Filter languages"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            placeholder="Filter languages"
            className="h-9 rounded-lg border border-line bg-bg px-3 outline-none focus:border-accent"
          />
          <div role="listbox" aria-label="Language" className="flex max-h-80 flex-col gap-3.5 overflow-y-auto pr-1">
            {groups.map((g) => (
              <div key={g} role="group" aria-label={g}>
                <div aria-hidden="true" className="mb-1 flex items-center gap-2 text-[11px] font-semibold tracking-wider text-muted uppercase">
                  {g}
                  <span className="h-px flex-1 bg-raised" />
                </div>
                <div className="ml-1 flex flex-col gap-0.5 border-l border-raised pl-2">
                  {shown
                    .filter((l) => l.group === g)
                    .map((l) => (
                      <button
                        key={l.id}
                        role="option"
                        aria-selected={lang === l.id}
                        onClick={() => pick(l.id)}
                        className={`flex h-8 items-center justify-between rounded-lg px-2.5 text-left ${lang === l.id ? "bg-accent/15 font-medium text-fg ring-1 ring-accent/60" : "text-muted hover:bg-raised/60 hover:text-fg"}`}
                      >
                        {l.label}
                        {lang === l.id && <span className="text-accent">✓</span>}
                      </button>
                    ))}
                </div>
              </div>
            ))}
            {groups.length === 0 && <div className="px-1 text-xs text-muted">No language matches “{filter}”.</div>}
          </div>
        </div>

        <div className="flex min-w-0 flex-1 flex-col gap-2.5">
          <div className="flex items-center gap-3">
            <div className="min-w-0">
              <div className="text-sm font-semibold">
                {current.group} · {current.label}
              </div>
              <div className="text-xs text-muted">{current.note}</div>
            </div>
            <span className="flex-1" />
            <span className="text-[11px] tracking-wide text-muted uppercase">Variables</span>
            <div role="radiogroup" aria-label="Variables" className="flex gap-0.5 rounded-lg bg-bg p-[3px]">
              {([["Resolved", false], ["Keep {{names}}", true]] as const).map(([label, v]) => (
                <button key={label} role="radio" aria-checked={keepNames === v} onClick={() => setKeepNames(v)} className={`rounded-md px-3 py-1 text-xs ${keepNames === v ? "bg-raised text-fg" : "text-muted"}`}>
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="relative">
            <div aria-label="Generated code" role="region" className="h-72 overflow-auto rounded-[10px] border border-line bg-bg py-3.5 pr-20 pl-4 font-mono text-xs leading-7">
              {code.split("\n").map((l, i) => (
                <div key={i} className="flex gap-3.5">
                  <span aria-hidden="true" className="w-5 shrink-0 text-right text-muted/60 select-none">
                    {i + 1}
                  </span>
                  <span className="whitespace-pre">
                    <Line text={l} />
                  </span>
                </div>
              ))}
            </div>
            <button onClick={() => void copy()} className="absolute top-2.5 right-2.5 flex h-7 items-center gap-1.5 rounded-lg border border-line bg-panel px-3 text-xs">
              {copied ? "Copied ✓" : "Copy"}
            </button>
          </div>

          {!keepNames && secrets.length > 0 && (
            <div role="note" className="flex gap-2 rounded-lg border border-warn/30 bg-warn/10 px-3 py-2.5 text-xs leading-relaxed text-warn">
              <span aria-hidden="true">⚠</span>
              <span>
                This code contains the value of <b className="font-mono font-medium">{secrets.join(", ")}</b> from your selected environments. Check it before sharing, or switch to “Keep {"{{names}}"}”.
              </span>
            </div>
          )}
          {built.missing.length > 0 && !keepNames && <div className="text-xs text-warn">Unresolved variables stay as typed: {built.missing.join(", ")}.</div>}
        </div>
      </div>

      <div className="flex justify-end border-t border-raised px-5 py-3.5">
        <button onClick={onClose} className="h-9 rounded-lg bg-accent px-4 font-semibold text-bg">
          Done
        </button>
      </div>
    </Dialog>
  );
}

import { useRef, useState } from "react";
import { TOKEN_CLASS, tokenize } from "../lib/highlight";
import { useActiveTab, useRequestStore } from "../store/requestStore";

const PRE_HINT = `// Runs before the request is built. Example:
rm.variables.set("requestId", rm.uuid());
rm.request.headers.set("X-Request-Id", rm.variables.get("requestId"));
`;
const POST_HINT = `// Runs after the response arrives. Example:
if (rm.response.ok) {
  rm.env.set("token", rm.response.json().token);
}
rm.log("took", rm.response.timeMs, "ms");
`;

const REFERENCE: [string, string][] = [
  ["rm.request.method / url / body", "Read or change them. Edits apply to this send only, never to the saved request. In a post-response script they show what was sent."],
  ["rm.request.headers", ".get(name) .set(name, value) .remove(name) .has(name) .all()   (names are case-insensitive)"],
  ["rm.request.json()", "The body parsed as JSON."],
  ["rm.response", "Post-response only: .status .statusText .ok .timeMs .size .body .text() .json() .headers.get(name)"],
  ["rm.variables", ".get(key) .set(key, value) .unset(key) .has(key). Set variables last until you close the app and win over environments. get() also reads environments and collection variables."],
  ["rm.env", ".get(key) .set(key, value) .unset(key) .name. Changes are saved in the selected environment with the highest priority."],
  ["rm.resolve(text)", "Fills in {{variables}} in a string."],
  ["rm.uuid()", "A new random UUID."],
  ["rm.log(...) / console.log(...)", "Shows in the Console tab of the response."],
];

const SECTIONS = [
  { id: "preScript", label: "Pre-request", hint: PRE_HINT },
  { id: "postScript", label: "Post-response", hint: POST_HINT },
] as const;

const TEXT = "font-mono text-xs leading-relaxed";
const PAD = "p-3";

/** A textarea with coloured code behind it: the real text is transparent, so typing and selecting stay native. */
function CodeBox({ label, value, placeholder, onChange }: { label: string; value: string; placeholder: string; onChange: (v: string) => void }) {
  const back = useRef<HTMLPreElement>(null);
  const tokens = tokenize(value);
  return (
    <div className="relative h-44 overflow-hidden rounded-lg border border-line bg-bg focus-within:border-accent">
      <pre ref={back} aria-hidden="true" className={`pointer-events-none absolute inset-0 overflow-hidden ${PAD} ${TEXT} whitespace-pre`}>
        {value === "" ? (
          <span className="text-muted/60">{placeholder}</span>
        ) : (
          <>
            {tokens.map((t, i) => (
              <span key={i} className={TOKEN_CLASS[t.kind]}>
                {t.text}
              </span>
            ))}
            {"\n"}
          </>
        )}
      </pre>
      <textarea
        aria-label={label}
        spellCheck={false}
        wrap="off"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onScroll={(e) => {
          if (!back.current) return;
          back.current.scrollTop = e.currentTarget.scrollTop;
          back.current.scrollLeft = e.currentTarget.scrollLeft;
        }}
        onKeyDown={(e) => {
          // Tab inserts spaces instead of leaving the box.
          if (e.key !== "Tab" || e.shiftKey) return;
          e.preventDefault();
          const t = e.currentTarget;
          t.setRangeText("  ", t.selectionStart, t.selectionEnd, "end");
          onChange(t.value);
        }}
        className={`absolute inset-0 h-full w-full resize-none overflow-auto bg-transparent ${PAD} ${TEXT} whitespace-pre text-transparent caret-fg outline-none selection:bg-accent/30`}
      />
    </div>
  );
}

export default function ScriptsEditor() {
  const { draft } = useActiveTab();
  const patch = useRequestStore((s) => s.patch);
  const [which, setWhich] = useState<(typeof SECTIONS)[number]["id"]>("preScript");
  const [help, setHelp] = useState(false);
  const section = SECTIONS.find((s) => s.id === which)!;

  return (
    <div className="flex gap-3">
      <div role="tablist" aria-orientation="vertical" aria-label="Script" className="flex w-36 shrink-0 flex-col gap-1">
        {SECTIONS.map((s) => {
          const filled = (draft[s.id] ?? "").trim() !== "";
          return (
            <button
              key={s.id}
              role="tab"
              aria-selected={which === s.id}
              onClick={() => setWhich(s.id)}
              className={`flex items-center gap-2 rounded-lg border-l-2 px-3 py-2 text-left ${which === s.id ? "border-accent bg-raised text-fg" : "border-transparent text-muted hover:bg-raised/50"}`}
            >
              {s.label}
              {filled && <span aria-label="has a script" className="ml-auto h-1.5 w-1.5 rounded-full bg-accent" />}
            </button>
          );
        })}
        <button onClick={() => setHelp((h) => !h)} aria-expanded={help} className="mt-2 rounded-lg px-3 py-1.5 text-left text-xs text-muted hover:text-fg">
          {help ? "Hide reference" : "Reference"}
        </button>
      </div>

      <div className="flex min-w-0 flex-1 flex-col gap-2.5">
        <div className="text-xs text-muted">
          JavaScript in a sandbox with no access to your files or the network.{" "}
          {which === "preScript" ? "A failing pre-request script stops the request." : "Errors show in the response's Console tab."}
        </div>
        {help && (
          <dl className="grid grid-cols-[max-content_1fr] gap-x-4 gap-y-1.5 rounded-lg border border-raised bg-bg p-3 text-xs">
            {REFERENCE.map(([k, v]) => (
              <div key={k} className="contents">
                <dt className="font-mono text-accent">{k}</dt>
                <dd className="text-muted">{v}</dd>
              </div>
            ))}
          </dl>
        )}
        <CodeBox key={which} label={`${section.label} script`} value={draft[which] ?? ""} placeholder={section.hint} onChange={(v) => patch({ [which]: v })} />
      </div>
    </div>
  );
}

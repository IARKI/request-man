import { useRef, useState } from "react";
import { TOKEN_CLASS, tokenize } from "../lib/highlight";
import { suggest, type Completion, type Suggestions } from "../lib/scriptCompletions";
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

interface Entry {
  code: string;
  text: string;
  post?: boolean;
}
const REFERENCE: { title: string; entries: Entry[] }[] = [
  {
    title: "Request",
    entries: [
      { code: "rm.request.method", text: "GET, POST, … Assign to change it. Edits apply to this send only, never to the saved request." },
      { code: "rm.request.url", text: "The full URL. In a pre-request script it still contains {{variables}}." },
      { code: "rm.request.body", text: "Raw body text for JSON, text and XML bodies. Empty for form bodies." },
      { code: "rm.request.json()", text: "The body parsed as JSON." },
      { code: "rm.request.headers.get(name)", text: "Value of a header, or undefined. Names are case-insensitive." },
      { code: "rm.request.headers.set(name, value)", text: "Add a header or replace its value." },
      { code: "rm.request.headers.remove(name)", text: "Delete a header." },
      { code: "rm.request.headers.has(name)", text: "True if the header exists." },
      { code: "rm.request.headers.all()", text: "A list of { key, value }." },
    ],
  },
  {
    title: "Response (post-response scripts only)",
    entries: [
      { code: "rm.response.status", text: "Status code, for example 200." },
      { code: "rm.response.statusText", text: "Status text, for example OK." },
      { code: "rm.response.ok", text: "True for 2xx." },
      { code: "rm.response.timeMs", text: "Time taken in milliseconds." },
      { code: "rm.response.size", text: "Size in bytes." },
      { code: "rm.response.body", text: "Body as text. Same as rm.response.text()." },
      { code: "rm.response.json()", text: "Body parsed as JSON. Throws if it is not JSON." },
      { code: "rm.response.headers.get(name)", text: "Value of a response header, or undefined." },
      { code: "rm.response.headers.has(name)", text: "True if the header exists." },
      { code: "rm.response.headers.all()", text: "A list of { key, value }." },
    ],
  },
  {
    title: "Variables",
    entries: [
      { code: "rm.variables.get(key)", text: "Reads script variables first, then environments and collection variables." },
      { code: "rm.variables.set(key, value)", text: "Lasts until you close the app and overrides environments. Values become text." },
      { code: "rm.variables.unset(key)", text: "Remove a script variable." },
      { code: "rm.variables.has(key)", text: "True if the variable has a value anywhere." },
      { code: "rm.env.get(key)", text: "Reads the selected environment with the highest priority." },
      { code: "rm.env.set(key, value)", text: "Saved into that environment. Throws if no environment is selected." },
      { code: "rm.env.unset(key)", text: "Remove a variable from that environment." },
      { code: "rm.env.name", text: "Name of that environment." },
    ],
  },
  {
    title: "Helpers",
    entries: [
      { code: "rm.resolve(text)", text: "Fills in {{variables}} in a string." },
      { code: "rm.uuid()", text: "A new random UUID." },
      { code: "rm.log(...values)", text: "Writes to the response's Console tab. console.log works too." },
      { code: "rm.phase", text: '"pre" or "post".' },
    ],
  },
];
const EXAMPLES: { title: string; code: string }[] = [
  { title: "Add a request id (pre-request)", code: 'rm.variables.set("requestId", rm.uuid());\nrm.request.headers.set("X-Request-Id", rm.variables.get("requestId"));' },
  { title: "Keep a login token (post-response)", code: 'if (rm.response.ok) {\n  rm.env.set("token", rm.response.json().accessToken);\n} else {\n  rm.log("login failed", rm.response.status);\n}' },
  { title: "Stamp the body (pre-request)", code: "rm.request.body = JSON.stringify({\n  ...rm.request.json(),\n  sentAt: new Date().toISOString(),\n});" },
];

/** Code shown with the same colours as the editor. */
function Code({ children }: { children: string }) {
  return (
    <code className="font-mono whitespace-pre">
      {tokenize(children).map((t, i) => (
        <span key={i} className={TOKEN_CLASS[t.kind]}>
          {t.text}
        </span>
      ))}
    </code>
  );
}

function Reference() {
  return (
    <div className="flex max-h-[30vh] min-h-24 flex-col gap-4 overflow-y-auto pr-1">
      <div className="text-xs text-muted">
        Everything is on the <Code>rm</Code> object. Values you set are converted to text, and changes made before an error in a script are kept.
      </div>
      {REFERENCE.map((g) => (
        <section key={g.title} aria-label={g.title} className="flex flex-col gap-1.5">
          <h3 className="text-[11px] tracking-wide text-muted uppercase">{g.title}</h3>
          <dl className="grid grid-cols-[minmax(0,max-content)_1fr] gap-x-5 gap-y-1.5 text-xs">
            {g.entries.map((e) => (
              <div key={e.code} className="contents">
                <dt>
                  <Code>{e.code}</Code>
                </dt>
                <dd className="text-muted">{e.text}</dd>
              </div>
            ))}
          </dl>
        </section>
      ))}
      <section aria-label="Examples" className="flex flex-col gap-2">
        <h3 className="text-[11px] tracking-wide text-muted uppercase">Examples</h3>
        {EXAMPLES.map((x) => (
          <div key={x.title} className="flex flex-col gap-1">
            <div className="text-xs text-muted">{x.title}</div>
            <pre className="overflow-x-auto rounded-lg border border-line bg-bg p-3 text-xs leading-relaxed">
              <Code>{x.code}</Code>
            </pre>
          </div>
        ))}
      </section>
    </div>
  );
}

const SECTIONS = [
  { id: "preScript", label: "Pre-request", hint: PRE_HINT },
  { id: "postScript", label: "Post-response", hint: POST_HINT },
] as const;
type Which = (typeof SECTIONS)[number]["id"] | "reference";

const TEXT = "font-mono text-xs leading-relaxed";
const PAD = "p-3";

const KIND_COLOR: Record<Completion["kind"], string> = { property: "text-[#7dd3fc]", method: "text-accent", keyword: "text-[#c4b5fd]", global: "text-[#38bdf8]" };

interface Popup {
  s: Suggestions;
  index: number;
  left: number;
  top: number;
}

/** A textarea with coloured code behind it: the real text is transparent, so typing and selecting stay native. */
function CodeBox({ label, value, placeholder, phase, onChange }: { label: string; value: string; placeholder: string; phase: "pre" | "post"; onChange: (v: string) => void }) {
  const back = useRef<HTMLPreElement>(null);
  const area = useRef<HTMLTextAreaElement>(null);
  const [popup, setPopup] = useState<Popup | null>(null);
  const tokens = tokenize(value);

  /** Screen position just under the caret, found from the monospace grid of the text. */
  const caretPoint = (text: string, caret: number) => {
    const ta = area.current!;
    const cs = getComputedStyle(ta);
    const probe = document.createElement("span");
    probe.style.cssText = `position:absolute;visibility:hidden;white-space:pre;font:${cs.font}`;
    probe.textContent = "0".repeat(20);
    document.body.appendChild(probe);
    const charW = probe.getBoundingClientRect().width / 20;
    probe.remove();
    const lineH = parseFloat(cs.lineHeight) || 19;
    const lines = text.slice(0, caret).split("\n");
    const r = ta.getBoundingClientRect();
    return {
      left: Math.min(r.left + parseFloat(cs.paddingLeft) + lines[lines.length - 1].length * charW - ta.scrollLeft, window.innerWidth - 300),
      top: r.top + parseFloat(cs.paddingTop) + lines.length * lineH - ta.scrollTop,
    };
  };

  const refresh = (text: string, caret: number) => {
    const s = suggest(text, caret, phase);
    if (!s) return setPopup(null);
    setPopup((prev) => ({ s, index: prev && prev.s.from === s.from ? Math.min(prev.index, s.items.length - 1) : 0, ...caretPoint(text, caret) }));
  };

  const accept = (c: Completion) => {
    const ta = area.current!;
    if (!popup) return;
    const caret = ta.selectionStart;
    const next = value.slice(0, popup.s.from) + c.insert + value.slice(caret);
    const pos = popup.s.from + c.insert.length - c.back;
    onChange(next);
    setPopup(null);
    requestAnimationFrame(() => {
      ta.focus();
      ta.setSelectionRange(pos, pos);
    });
  };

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
        ref={area}
        aria-label={label}
        aria-autocomplete="list"
        spellCheck={false}
        wrap="off"
        value={value}
        onChange={(e) => {
          onChange(e.target.value);
          refresh(e.target.value, e.target.selectionStart);
        }}
        onBlur={() => setPopup(null)}
        onClick={() => setPopup(null)}
        onScroll={(e) => {
          if (back.current) {
            back.current.scrollTop = e.currentTarget.scrollTop;
            back.current.scrollLeft = e.currentTarget.scrollLeft;
          }
          setPopup(null);
        }}
        onKeyDown={(e) => {
          if (popup) {
            const n = popup.s.items.length;
            if (e.key === "ArrowDown" || e.key === "ArrowUp") {
              e.preventDefault();
              setPopup({ ...popup, index: (popup.index + (e.key === "ArrowDown" ? 1 : n - 1)) % n });
              return;
            }
            if (e.key === "Enter" || e.key === "Tab") {
              e.preventDefault();
              accept(popup.s.items[popup.index]);
              return;
            }
            if (e.key === "Escape") {
              e.preventDefault();
              e.stopPropagation();
              setPopup(null);
              return;
            }
          }
          if (e.key === "Tab" && !e.shiftKey) {
            // Tab inserts spaces instead of leaving the box.
            e.preventDefault();
            const ta = e.currentTarget;
            ta.setRangeText("  ", ta.selectionStart, ta.selectionEnd, "end");
            onChange(ta.value);
          }
        }}
        className={`absolute inset-0 h-full w-full resize-none overflow-auto bg-transparent ${PAD} ${TEXT} whitespace-pre text-transparent caret-fg outline-none selection:bg-accent/30`}
      />
      {popup && (
        <ul
          role="listbox"
          aria-label="Suggestions"
          style={{ position: "fixed", left: popup.left, top: popup.top, zIndex: 60 }}
          className="max-h-44 w-72 overflow-y-auto rounded-lg border border-line bg-panel py-1 text-xs shadow-xl"
        >
          {popup.s.items.map((c, i) => (
            <li
              key={c.label}
              role="option"
              aria-selected={i === popup.index}
              // mousedown, not click: the textarea would lose focus (and close the list) before a click lands.
              onMouseDown={(e) => {
                e.preventDefault();
                accept(c);
              }}
              onMouseEnter={() => setPopup({ ...popup, index: i })}
              className={`flex items-baseline gap-2 px-2.5 py-1 ${i === popup.index ? "bg-raised" : ""}`}
            >
              <span className={`font-mono ${KIND_COLOR[c.kind]}`}>{c.label}</span>
              <span className="truncate text-muted">{c.detail}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export default function ScriptsEditor() {
  const { draft } = useActiveTab();
  const patch = useRequestStore((s) => s.patch);
  const [which, setWhich] = useState<Which>("preScript");
  const section = SECTIONS.find((s) => s.id === which);

  const tab = (id: Which, label: string, dot = false) => (
    <button
      key={id}
      role="tab"
      aria-selected={which === id}
      onClick={() => setWhich(id)}
      className={`flex items-center gap-2 rounded-lg border-l-2 px-3 py-2 text-left ${which === id ? "border-accent bg-raised text-fg" : "border-transparent text-muted hover:bg-raised/50"}`}
    >
      {label}
      {dot && <span aria-label="has a script" className="ml-auto h-1.5 w-1.5 rounded-full bg-accent" />}
    </button>
  );

  return (
    <div className="flex gap-3">
      <div role="tablist" aria-orientation="vertical" aria-label="Script" className="flex w-36 shrink-0 flex-col gap-1">
        {SECTIONS.map((s) => tab(s.id, s.label, (draft[s.id] ?? "").trim() !== ""))}
        {tab("reference", "Reference")}
      </div>

      <div className="flex min-w-0 flex-1 flex-col gap-2.5">
        {section ? (
          <>
            <div className="text-xs text-muted">
              JavaScript in a sandbox with no access to your files or the network.{" "}
              {which === "preScript" ? "A failing pre-request script stops the request." : "Errors show in the response's Console tab."}
            </div>
            <CodeBox key={which} label={`${section.label} script`} value={draft[section.id] ?? ""} placeholder={section.hint} phase={which === "preScript" ? "pre" : "post"} onChange={(v) => patch({ [section.id]: v })} />
          </>
        ) : (
          <Reference />
        )}
      </div>
    </div>
  );
}

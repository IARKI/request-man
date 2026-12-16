import { useEffect, useMemo, useRef, useState } from "react";
import { DYNAMIC_VARIABLES } from "../lib/dynamic";
import { TOKEN_CLASS, tokenizeBody, type Token } from "../lib/highlight";
import { interpolate } from "../lib/resolve";
import { typingEdit } from "../lib/typing";
import { record, redo, undo } from "../lib/undo";
import { useResolvedVars } from "../lib/useVars";
import { checkBody } from "../lib/validate";

const TEXT = "font-mono text-xs leading-5 whitespace-pre";

const MARK = "underline decoration-danger decoration-wavy underline-offset-4";

/** What to underline for an error at `offset`: the word or {{variable}} there, else one character. */
function underline(text: string, offset: number): [number, number] {
  let from = offset;
  // Nothing visible to underline (a missing comma sits at the end of a line): take the character before.
  if (/^\s?$/.test(text[from] ?? "")) {
    const before = text.slice(0, from).trimEnd().length - 1;
    if (before >= 0) from = before;
  }
  const word = /^(\{\{[^{}\n]*\}\}|[\w$.-]+)/.exec(text.slice(from));
  return [from, from + (word ? word[0].length : 1)];
}

/** Cut the tokens where the underline starts and ends. */
function pieces(tokens: Token[], range: [number, number] | null) {
  let at = 0;
  return tokens.flatMap((t) => {
    const start = at;
    at += t.text.length;
    const cut = (n: number) => Math.min(Math.max(n - start, 0), t.text.length);
    const [a, b] = range ? [cut(range[0]), cut(range[1])] : [0, 0];
    return [
      { kind: t.kind, text: t.text.slice(0, a), marked: false },
      { kind: t.kind, text: t.text.slice(a, b), marked: true },
      { kind: t.kind, text: t.text.slice(b), marked: false },
    ].filter((p) => p.text);
  });
}

/**
 * A code view with line numbers and colours. The textarea on top has transparent text, so typing and
 * selecting stay native; the coloured copy and the line numbers behind it follow its scroll position.
 */
export default function CodeEditor({ historyKey, label, language, value, placeholder, onChange }: { historyKey: string; label: string; language: "json" | "xml" | "text"; value: string; placeholder: string; onChange: (v: string) => void }) {
  const code = useRef<HTMLPreElement>(null);
  const numbers = useRef<HTMLPreElement>(null);
  const area = useRef<HTMLTextAreaElement>(null);
  const vars = useResolvedVars();
  // Every change is noted here, whether typed or made by a button such as Prettify.
  useEffect(() => record(historyKey, value, area.current!.selectionStart), [historyKey, value]);
  const problem = useMemo(() => (language === "text" ? null : checkBody(value, language, (v) => interpolate(v, vars).text)), [value, language, vars]);
  const tokens = useMemo(() => tokenizeBody(value, language), [value, language]);
  const lines = useMemo(() => Array.from({ length: value.split("\n").length }, (_, i) => i + 1).join("\n"), [value]);
  const mark = useRef<HTMLSpanElement>(null);
  const [tip, setTip] = useState<{ x: number; y: number } | null>(null);
  const range = problem && underline(value, problem.offset);
  const known = new Set([...vars.map((v) => v.key), ...DYNAMIC_VARIABLES]);
  const unknown = (text: string) => !known.has(text.slice(2, -2).trim());

  return (
    <div className="flex min-h-24 flex-1 flex-col">
      <div className="flex min-h-0 w-full flex-1 overflow-hidden rounded-lg border border-line bg-bg focus-within:border-accent">
        <div aria-hidden="true" className="shrink-0 overflow-hidden border-r border-raised bg-panel/50">
          <pre ref={numbers} className={`min-w-10 px-2 py-3 text-right text-muted/60 select-none ${TEXT}`}>
            {lines}
          </pre>
        </div>
        <div className="relative min-w-0 flex-1 overflow-hidden">
          <pre ref={code} aria-hidden="true" className={`pointer-events-none absolute top-0 left-0 p-3 ${TEXT}`}>
            {value === "" ? (
              <span className="text-muted/60">{placeholder}</span>
            ) : (
              <>
                {pieces(tokens, range).map((t, i) => (
                  <span key={i} ref={t.marked ? mark : undefined} className={`${t.kind === "variable" && unknown(t.text) ? "text-danger" : TOKEN_CLASS[t.kind]} ${t.marked ? MARK : ""}`}>
                    {t.text}
                  </span>
                ))}
                {range && range[0] === value.length && (
                  <span ref={mark} className={MARK}>
                    {" "}
                  </span>
                )}
              </>
            )}
          </pre>
          <textarea
            ref={area}
            aria-label={label}
            aria-invalid={!!problem}
            spellCheck={false}
            wrap="off"
            value={value}
            onChange={(e) => {
              setTip(null);
              onChange(e.target.value);
            }}
            onMouseMove={(e) => {
              const r = problem && mark.current?.getClientRects()[0];
              const over = !!r && e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
              setTip(over ? { x: Math.min(r.left, window.innerWidth - 390), y: r.bottom + 6 } : null);
            }}
            onMouseLeave={() => setTip(null)}
            onScroll={(e) => {
              setTip(null);
              const { scrollTop, scrollLeft } = e.currentTarget;
              // Moved, not scrolled: the textarea's scrollbars would let it travel further than the layers can.
              if (code.current) code.current.style.transform = `translate(${-scrollLeft}px, ${-scrollTop}px)`;
              if (numbers.current) numbers.current.style.transform = `translateY(${-scrollTop}px)`;
            }}
            onKeyDown={(e) => {
              // Undo and redo use our history: the browser's own is lost when the text is set from outside.
              const key = e.key.toLowerCase();
              if ((e.ctrlKey || e.metaKey) && !e.altKey && (key === "z" || key === "y")) {
                e.preventDefault();
                const state = (key === "y" || e.shiftKey ? redo : undo)(historyKey);
                if (!state) return;
                const ta = e.currentTarget;
                onChange(state.value);
                requestAnimationFrame(() => ta.setSelectionRange(state.caret, state.caret));
                return;
              }
              // Leave shortcuts, Shift+Tab (moves focus) and input-method composing to the browser.
              if (e.ctrlKey || e.metaKey || e.nativeEvent.isComposing || (e.key === "Tab" && e.shiftKey)) return;
              const ta = e.currentTarget;
              const edit = typingEdit(ta.value, ta.selectionStart, ta.selectionEnd, e.key, language);
              if (!edit) return;
              e.preventDefault();
              if (edit.insert || edit.from !== edit.to) {
                ta.setSelectionRange(edit.from, edit.to);
                // execCommand fires a normal input event; setRangeText is the fallback.
                if (!document.execCommand(edit.insert ? "insertText" : "delete", false, edit.insert)) {
                  ta.setRangeText(edit.insert, edit.from, edit.to, "end");
                  onChange(ta.value);
                }
              }
              ta.setSelectionRange(edit.start, edit.end);
            }}
            className={`absolute inset-0 h-full w-full resize-none overflow-auto bg-transparent p-3 text-transparent caret-fg outline-none selection:bg-accent/30 ${TEXT}`}
          />
        </div>
      </div>
      {problem && (
        <span role="status" className="sr-only">
          Line {problem.line}, column {problem.column}: {problem.message}
        </span>
      )}
      {problem && tip && (
        <div role="tooltip" style={{ left: tip.x, top: tip.y }} className="pointer-events-none fixed z-[60] max-w-sm rounded-lg border border-line bg-panel px-3 py-2 text-xs text-danger shadow-2xl">
          {problem.message}
        </div>
      )}
    </div>
  );
}

import { useMemo } from "react";
import { TOKEN_CLASS, tokenizeCode, type CodeLanguage, type Token } from "../lib/highlight";

/** Above this size colouring and line numbers would make the app sluggish, so text is shown plain. */
const LIMIT = 200_000;
const MAX_MATCHES = 2000;

/** Where `query` occurs in `text`, ignoring case. */
function matches(text: string, query: string): [number, number][] {
  const found: [number, number][] = [];
  const haystack = text.toLowerCase();
  const needle = query.toLowerCase();
  for (let i = needle ? haystack.indexOf(needle) : -1; i !== -1 && found.length < MAX_MATCHES; i = haystack.indexOf(needle, i + needle.length)) found.push([i, i + needle.length]);
  return found;
}

interface Piece extends Token {
  marked: boolean;
}

/** Tokens cut into lines, and again wherever a search match starts or ends. */
function lines(tokens: Token[], found: [number, number][]): Piece[][] {
  const out: Piece[][] = [[]];
  let at = 0;
  let next = 0;
  for (const token of tokens) {
    token.text.split("\n").forEach((part, i) => {
      if (i) {
        out.push([]);
        at += 1;
      }
      const end = at + part.length;
      while (at < end) {
        while (next < found.length && found[next][1] <= at) next++;
        const match = found[next];
        const marked = !!match && match[0] <= at;
        const stop = Math.min(end, match ? (marked ? match[1] : match[0]) : end);
        out[out.length - 1].push({ kind: token.kind, text: part.slice(part.length - (end - at), part.length - (end - stop)), marked });
        at = stop;
      }
    });
  }
  return out;
}

/**
 * Read-only code in the same colours as the editor, with line numbers. Builds React nodes (never
 * HTML strings), so what a server sends cannot inject markup.
 */
export default function CodeView({ text, language, query = "" }: { text: string; language: CodeLanguage; query?: string }) {
  const rows = useMemo(() => {
    const plain = text.length > LIMIT;
    const found = matches(text, query);
    if (plain && !query) return null;
    return lines(plain ? [{ kind: "plain", text }] : tokenizeCode(text, language), found);
  }, [text, language, query]);

  if (!rows) return <pre className="font-mono text-xs leading-5 break-words whitespace-pre-wrap">{text}</pre>;
  return (
    <pre className="code-lines font-mono text-xs leading-5 break-words whitespace-pre-wrap" style={{ ["--digits" as string]: String(rows.length).length }}>
      {rows.map((row, i) => (
        <div key={i}>
          {row.map((p, j) =>
            p.marked ? (
              <mark key={j} className="rounded bg-accent/40 text-fg">
                {p.text}
              </mark>
            ) : (
              <span key={j} className={TOKEN_CLASS[p.kind]}>
                {p.text}
              </span>
            ),
          )}
          {row.length === 0 && "\u200b"}
        </div>
      ))}
    </pre>
  );
}

import type { ReactNode } from "react";

const TOKEN = /("(?:\\.|[^"\\])*")(\s*:)?|\b(true|false|null)\b|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/g;

/** Colors JSON tokens. Builds React nodes (never HTML strings), so response content cannot inject markup. */
export default function JsonView({ text }: { text: string }) {
  const out: ReactNode[] = [];
  let last = 0;
  let n = 0;
  for (const m of text.matchAll(TOKEN)) {
    const i = m.index ?? 0;
    if (i > last) out.push(text.slice(last, i));
    const cls = m[1] ? (m[2] ? "text-[#38bdf8]" : "text-ok") : m[3] ? "text-accent" : "text-warn";
    if (m[1] && m[2]) {
      out.push(<span key={n++} className={cls}>{m[1]}</span>, m[2]);
    } else {
      out.push(<span key={n++} className={cls}>{m[0]}</span>);
    }
    last = i + m[0].length;
  }
  if (last < text.length) out.push(text.slice(last));
  return <>{out}</>;
}

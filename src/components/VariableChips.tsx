import { extractVariables } from "../lib/resolve";
import type { ResolvedVar } from "../lib/resolve";
import { DYNAMIC_VARIABLES } from "../lib/dynamic";

/** The {{variables}} a request uses, each marked resolved or missing, with its value on hover. */
export default function VariableChips({ texts, vars }: { texts: string[]; vars: ResolvedVar[] }) {
  const names = [...new Set(texts.flatMap(extractVariables))];
  if (!names.length) return null;
  const map = new Map(vars.map((v) => [v.key, v]));
  return (
    <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
      <span className="tracking-wide text-muted uppercase">Variables</span>
      {names.map((n) => {
        const v = map.get(n);
        const dynamic = DYNAMIC_VARIABLES.includes(n);
        const ok = v || dynamic;
        const title = v ? `${v.from.environment}: ${v.secret ? "••••••••" : v.value}` : dynamic ? "Generated for each send" : "Not defined. Select an environment that has it.";
        return (
          <span key={n} title={title} className={`rounded-full border px-2 py-0.5 font-mono ${ok ? "border-info/40 text-info" : "border-danger/50 text-danger"}`}>
            {ok ? "" : "⚠ "}
            {n}
          </span>
        );
      })}
    </div>
  );
}

import { useState } from "react";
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

export default function ScriptsEditor() {
  const { draft } = useActiveTab();
  const patch = useRequestStore((s) => s.patch);
  const [help, setHelp] = useState(false);

  const area = (label: string, field: "preScript" | "postScript", placeholder: string) => (
    <label className="flex flex-col gap-1.5">
      <span className="text-[11px] tracking-wide text-muted uppercase">{label}</span>
      <textarea
        aria-label={label}
        spellCheck={false}
        value={draft[field] ?? ""}
        placeholder={placeholder}
        onChange={(e) => patch({ [field]: e.target.value })}
        onKeyDown={(e) => {
          // Tab inserts spaces instead of leaving the box.
          if (e.key !== "Tab" || e.shiftKey) return;
          e.preventDefault();
          const t = e.currentTarget;
          t.setRangeText("  ", t.selectionStart, t.selectionEnd, "end");
          patch({ [field]: t.value });
        }}
        className="h-32 resize-y rounded-lg border border-line bg-bg p-3 font-mono text-xs leading-relaxed outline-none focus:border-accent"
      />
    </label>
  );

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-3 text-xs text-muted">
        <span>JavaScript, run in a sandbox with no access to your files or the network. A failing pre-request script stops the request.</span>
        <button onClick={() => setHelp((h) => !h)} aria-expanded={help} className="ml-auto shrink-0 rounded border border-line px-2 py-0.5 text-fg">
          {help ? "Hide reference" : "Reference"}
        </button>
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
      {area("Pre-request script", "preScript", PRE_HINT)}
      {area("Post-response script", "postScript", POST_HINT)}
    </div>
  );
}

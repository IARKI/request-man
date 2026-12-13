import { tokenize } from "./highlight";

export interface Completion {
  label: string;
  /** Text to insert in place of what was typed. */
  insert: string;
  /** Move the caret this many characters back after inserting, e.g. to land between "()" */
  back: number;
  detail: string;
  kind: "property" | "method" | "keyword" | "global";
}

type Member = { name: string; detail: string; kind: "property" | "method"; args?: boolean; post?: boolean };

const m = (name: string, detail: string, args = true, post = false): Member => ({ name, detail, kind: "method", args, post });
const p = (name: string, detail: string, post = false): Member => ({ name, detail, kind: "property", post });

/** What can follow each dotted path. */
const TREE: Record<string, Member[]> = {
  rm: [
    p("request", "The request being sent"),
    p("response", "The response (post-response scripts only)", true),
    p("variables", "Variables that last until the app closes"),
    p("env", "The selected environment with the highest priority"),
    p("phase", '"pre" or "post"'),
    m("resolve", "(text) Fill in {{variables}} in a string"),
    m("uuid", "() A new random UUID", false),
    m("log", "(...values) Write to the Console tab"),
  ],
  "rm.request": [
    p("method", "GET, POST, …"),
    p("url", "Full URL, may contain {{variables}}"),
    p("body", "Raw body text (JSON, text, XML)"),
    p("headers", "Request headers"),
    m("json", "() Body parsed as JSON", false),
  ],
  "rm.request.headers": [
    m("get", "(name) Value or undefined"),
    m("set", "(name, value) Add or replace"),
    m("remove", "(name)"),
    m("has", "(name)"),
    m("all", "() List of { key, value }", false),
  ],
  "rm.response": [
    p("status", "Status code", true),
    p("statusText", "Status text", true),
    p("ok", "True for 2xx", true),
    p("timeMs", "Time taken in ms", true),
    p("size", "Size in bytes", true),
    p("body", "Body text", true),
    p("headers", "Response headers", true),
    m("text", "() Body as text", false, true),
    m("json", "() Body parsed as JSON", false, true),
  ],
  "rm.response.headers": [m("get", "(name) Value or undefined", true, true), m("has", "(name)", true, true), m("all", "() List of { key, value }", false, true)],
  "rm.variables": [m("get", "(key)"), m("set", "(key, value)"), m("unset", "(key)"), m("has", "(key)")],
  "rm.env": [p("name", "Name of the environment written to"), m("get", "(key)"), m("set", "(key, value) Saved in the environment"), m("unset", "(key)")],
  console: [m("log", "(...values)"), m("info", "(...values)"), m("warn", "(...values)"), m("error", "(...values)")],
  JSON: [m("parse", "(text)"), m("stringify", "(value)")],
  Math: [m("round", "(n)"), m("floor", "(n)"), m("ceil", "(n)"), m("max", "(...n)"), m("min", "(...n)"), m("random", "()", false)],
  Date: [m("now", "() Milliseconds since 1970", false)],
};

const KEYWORDS = ["const", "let", "var", "function", "return", "if", "else", "for", "while", "break", "continue", "switch", "case", "try", "catch", "finally", "throw", "new", "typeof", "async", "await", "true", "false", "null", "undefined"];
const GLOBALS: [string, string][] = [["rm", "RequestMan scripting object"], ["console", "console.log(...)"], ["JSON", "parse and stringify"], ["Math", "Math functions"], ["Date", "Dates"]];

export interface Suggestions {
  /** Index in the text where the typed word starts; accepted items replace from here to the caret. */
  from: number;
  items: Completion[];
}

const asCompletion = (x: Member): Completion => ({
  label: x.name,
  insert: x.kind === "method" ? (x.args ? `${x.name}()` : `${x.name}()`) : x.name,
  back: x.kind === "method" && x.args ? 1 : 0,
  detail: x.detail,
  kind: x.kind,
});

/** Suggestions for the caret position, or null when there is nothing useful to offer. */
export function suggest(text: string, caret: number, phase: "pre" | "post"): Suggestions | null {
  const before = text.slice(0, caret);
  // No suggestions inside strings or comments.
  let at = 0;
  for (const t of tokenize(before)) {
    const end = at + t.text.length;
    if ((t.kind === "string" || t.kind === "comment") && end >= before.length) {
      const closed = t.kind === "string" ? t.text.length > 1 && t.text.endsWith(t.text[0]) && !t.text.endsWith("\\" + t.text[0]) : t.kind === "comment" && t.text.startsWith("/*") && t.text.endsWith("*/");
      if (!closed) return null;
    }
    at = end;
  }

  const match = /((?:[A-Za-z_$][\w$]*\.)*)([A-Za-z_$][\w$]*)?$/.exec(before);
  if (!match) return null;
  const path = match[1].replace(/\.$/, "");
  const prefix = match[2] ?? "";
  const from = caret - prefix.length;
  const starts = (s: string) => s.toLowerCase().startsWith(prefix.toLowerCase());

  let items: Completion[];
  if (path === "") {
    if (prefix.length < 1 || /\d$/.test(before.slice(0, from))) return null;
    items = [
      ...GLOBALS.filter(([n]) => starts(n)).map(([n, d]) => ({ label: n, insert: n, back: 0, detail: d, kind: "global" as const })),
      ...KEYWORDS.filter(starts).map((k) => ({ label: k, insert: k, back: 0, detail: "keyword", kind: "keyword" as const })),
    ];
  } else {
    const members = TREE[path];
    if (!members) return null;
    // A call result such as rm.request.json(). is not in the tree, so it never reaches here.
    items = members.filter((x) => starts(x.name) && (phase === "post" || !x.post)).map(asCompletion);
  }
  items = items.filter((i) => i.label !== prefix || items.length > 1);
  if (items.length === 0 || (items.length === 1 && items[0].label === prefix)) return null;
  return { from, items };
}

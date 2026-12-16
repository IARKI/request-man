/** What a key press should do instead of its default: replace from–to with `insert`, then select start–end. */
export interface Edit {
  from: number;
  to: number;
  insert: string;
  start: number;
  end: number;
}

const UNIT = "  ";
const PAIRS: Record<string, string> = { "{": "}", "[": "]", '"': '"', "'": "'" };

const count = (text: string, ch: string) => text.split(ch).length - 1;

/** Is the caret inside a JSON string? Strings cannot span lines, so the current line is enough. */
function inString(before: string): boolean {
  let inside = false;
  for (let i = before.lastIndexOf("\n") + 1; i < before.length; i++) {
    if (inside && before[i] === "\\") i++;
    else if (before[i] === '"') inside = !inside;
  }
  return inside;
}

const inTag = (before: string) => before.lastIndexOf("<") > before.lastIndexOf(">");

/** The name of the opening tag that ends at the end of `text`, if one does. */
const openedTag = (text: string) => /<([A-Za-z_][\w.:-]*)(?:\s+(?:"[^"]*"|'[^']*'|[^<>"'])*)?(?<!\/)>$/.exec(text)?.[1];

/**
 * Editor help while typing: closes brackets, quotes and XML tags, steps over a closer that is already
 * there, and keeps indentation. Returns null when the key should behave as usual.
 */
export function typingEdit(value: string, start: number, end: number, key: string, language: "json" | "xml" | "text"): Edit | null {
  const before = value.slice(0, start);
  const after = value.slice(end);
  const prev = before.slice(-1);
  const next = after[0] ?? "";
  const selected = value.slice(start, end);
  const indent = /^[ \t]*/.exec(before.slice(before.lastIndexOf("\n") + 1))![0];
  const edit = (insert: string, caret = insert.length, from = start, to = end): Edit => ({ from, to, insert, start: from + caret, end: from + caret });
  const skip = () => edit("", 1, start, start);

  if (key === "Tab") return edit(UNIT);

  if (key === "Enter") {
    const last = before.trimEnd().slice(-1);
    const onSameLine = !before.slice(before.trimEnd().length).includes("\n");
    if (onSameLine && (last === "{" || last === "[")) {
      const close = PAIRS[last];
      const deeper = `\n${indent}${UNIT}`;
      const rest = after.replace(/^[ \t]+/, "");
      const to = end + after.length - rest.length;
      // The closer is right here: move it to its own line. There is none yet: add it.
      if (rest.startsWith(close)) return edit(`${deeper}\n${indent}`, deeper.length, start, to);
      if (count(value, last) > count(value, close) && (rest === "" || rest.startsWith("\n"))) return edit(`${deeper}\n${indent}${close}`, deeper.length, start, to);
      return edit(deeper);
    }
    if (language === "xml") {
      const tag = openedTag(before);
      if (tag) {
        const deeper = `\n${indent}${UNIT}`;
        return after.startsWith(`</${tag}>`) ? edit(`${deeper}\n${indent}`, deeper.length) : edit(deeper);
      }
    }
    return indent ? edit(`\n${indent}`) : null;
  }

  if (key === "Backspace") {
    const empty = start === end && PAIRS[prev] !== undefined && PAIRS[prev] === next;
    return empty ? edit("", 0, start - 1, start + 1) : null;
  }

  if (language === "xml" && key === ">" && start === end) {
    const tag = openedTag(`${before}>`);
    return tag && !after.startsWith(`</${tag}>`) ? edit(`></${tag}>`, 1) : null;
  }

  const json = language === "json";
  const string = json && inString(before);
  const quote = (key === '"' && (json || (language === "xml" && inTag(before)))) || (key === "'" && language === "xml" && inTag(before));

  if (start === end && next === key) {
    if (quote && (!json || (string && prev !== "\\"))) return skip();
    // Step over a bracket only if it already has its partner, so a missing one can still be typed.
    if ((key === "}" && count(value, "{") <= count(value, "}")) || (key === "]" && count(value, "[") <= count(value, "]"))) return skip();
  }

  if ((key === "}" || key === "]") && start === end && indent.length >= UNIT.length && before.endsWith(`\n${indent}`)) {
    return edit(key, 1, start - UNIT.length, end);
  }

  // In text, XML and JSON strings only {{variables}} get their braces closed.
  const variable = key === "{" && prev === "{";
  const bracket = (key === "{" || key === "[") && json && !string;
  if (!quote && !bracket && !variable) return null;

  const close = PAIRS[key];
  if (selected) return { from: start, to: end, insert: key + selected + close, start: start + 1, end: end + 1 };
  if (next && !/[\s}\]),:>/"']/.test(next)) return null;
  if (quote && (string || prev === "\\" || /\w/.test(prev))) return null;
  // The second brace of a variable inside a string: the first one was left open, so close both.
  if (variable && next !== "}") return edit("{}}", 1);
  return edit(key + close, 1);
}

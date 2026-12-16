const PART = /<!--[\s\S]*?(?:-->|$)|<(script|style|pre|textarea)\b(?:"[^"]*"|'[^']*'|[^<>"'])*>[\s\S]*?(?:<\/\1\s*>|$)|<[/!?]?[A-Za-z](?:"[^"]*"|'[^']*'|[^<>"'])*>?|[^<]+|</gi;
const VOID = new Set(["area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "source", "track", "wbr"]);
// These close an open sibling of the same name, as the browser does.
const SELF_NESTING = new Set(["li", "p", "tr", "td", "th", "option", "dt", "dd"]);

/**
 * Indent HTML for reading only. It never rejects input, and it may move whitespace between
 * elements, so it is for showing a page's source, not for changing it.
 */
export function prettyHtml(src: string): string {
  const parts = (src.match(PART) ?? []).filter((p) => p.trim());
  const open: string[] = [];
  const lines: string[] = [];
  const push = (text: string) => lines.push("  ".repeat(open.length) + text);
  for (let i = 0; i < parts.length; i++) {
    const part = parts[i].trim();
    const closing = /^<\/([A-Za-z][\w:-]*)/.exec(part)?.[1].toLowerCase();
    const name = /^<([A-Za-z][\w:-]*)/.exec(part)?.[1].toLowerCase();
    if (closing) {
      const at = open.lastIndexOf(closing);
      if (at >= 0) open.length = at;
      push(part);
    } else if (!name || VOID.has(name) || part.endsWith("/>") || /^<(script|style|pre|textarea)\b/i.test(part)) {
      push(part);
    } else {
      if (SELF_NESTING.has(name) && open[open.length - 1] === name) open.pop();
      const text = parts[i + 1]?.trim() ?? "";
      const end = parts[i + 2]?.trim().toLowerCase() ?? "";
      // <title>Short text</title> stays on one line.
      if (end.startsWith(`</${name}`) && text[0] !== "<" && !text.includes("\n")) {
        push(part + text + parts[i + 2].trim());
        i += 2;
      } else if (text.toLowerCase().startsWith(`</${name}`)) {
        push(part + text);
        i += 1;
      } else {
        push(part);
        open.push(name);
      }
    }
  }
  return lines.join("\n");
}

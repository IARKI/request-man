export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

export function isValidJson(text: string): boolean {
  try {
    JSON.parse(text);
    return true;
  } catch {
    return false;
  }
}

/**
 * Re-indent valid JSON without parsing values, so large numbers keep their exact digits.
 * Returns the input unchanged when it is not valid JSON.
 */
export function prettyJson(src: string): string {
  if (!isValidJson(src)) return src;
  let out = "";
  let indent = 0;
  let inStr = false;
  let esc = false;
  const pad = () => "  ".repeat(indent);
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (inStr) {
      out += ch;
      if (esc) esc = false;
      else if (ch === "\\") esc = true;
      else if (ch === '"') inStr = false;
      continue;
    }
    if (ch === '"') {
      inStr = true;
      out += ch;
    } else if (/\s/.test(ch)) {
      continue;
    } else if (ch === "{" || ch === "[") {
      let j = i + 1;
      while (/\s/.test(src[j] ?? "")) j++;
      const close = ch === "{" ? "}" : "]";
      if (src[j] === close) {
        out += ch + close;
        i = j;
      } else {
        indent++;
        out += `${ch}\n${pad()}`;
      }
    } else if (ch === "}" || ch === "]") {
      indent--;
      out += `\n${pad()}${ch}`;
    } else if (ch === ",") {
      out += `,\n${pad()}`;
    } else if (ch === ":") {
      out += ": ";
    } else {
      out += ch;
    }
  }
  return out;
}

/** "Today", "Yesterday", or a date, in the user's locale. */
export function dayLabel(at: number, now = Date.now()): string {
  const day = (t: number) => {
    const d = new Date(t);
    return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  };
  const diff = Math.round((day(now) - day(at)) / 86_400_000);
  if (diff === 0) return "Today";
  if (diff === 1) return "Yesterday";
  return new Date(at).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric", year: diff > 300 ? "numeric" : undefined });
}

export const timeLabel = (at: number) => new Date(at).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });

/** Group newest-first entries under day labels, keeping order. */
export function groupByDay<T extends { at: number }>(items: T[], now = Date.now()): { label: string; items: T[] }[] {
  const groups: { label: string; items: T[] }[] = [];
  for (const it of items) {
    const label = dayLabel(it.at, now);
    const last = groups[groups.length - 1];
    if (last && last.label === label) last.items.push(it);
    else groups.push({ label, items: [it] });
  }
  return groups;
}

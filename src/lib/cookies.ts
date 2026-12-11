export interface Cookie {
  name: string;
  value: string;
  attrs: string;
}

/** Parse Set-Cookie response headers into name, value and the remaining attributes. */
export function parseSetCookies(headers: [string, string][]): Cookie[] {
  return headers
    .filter(([k]) => k.toLowerCase() === "set-cookie")
    .map(([, v]) => {
      const [pair, ...rest] = v.split(";");
      const eq = pair.indexOf("=");
      return { name: (eq >= 0 ? pair.slice(0, eq) : pair).trim(), value: eq >= 0 ? pair.slice(eq + 1).trim() : "", attrs: rest.map((a) => a.trim()).filter(Boolean).join("; ") };
    });
}

export function contentType(headers: [string, string][]): string {
  return headers.find(([k]) => k.toLowerCase() === "content-type")?.[1].split(";")[0].trim().toLowerCase() ?? "";
}

/** Count case-insensitive matches of `needle` in `text`. */
export function countMatches(text: string, needle: string): number {
  if (!needle) return 0;
  const t = text.toLowerCase();
  const n = needle.toLowerCase();
  let count = 0;
  for (let i = t.indexOf(n); i !== -1; i = t.indexOf(n, i + n.length)) count++;
  return count;
}

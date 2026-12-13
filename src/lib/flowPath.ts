/** Read a value from parsed JSON by path: `data.items.0.id` or `data.items[0].id`. Undefined when absent. */
export function getPath(value: unknown, path: string): unknown {
  const parts = path
    .trim()
    .replace(/^\$\.?/, "")
    .replace(/\[(\w+)\]/g, ".$1")
    .split(".")
    .filter((p) => p !== "");
  let cur: unknown = value;
  for (const p of parts) {
    if (cur === null || typeof cur !== "object") return undefined;
    if (Array.isArray(cur)) {
      if (!/^\d+$/.test(p)) return undefined;
      cur = cur[Number(p)];
    } else {
      const o = cur as Record<string, unknown>;
      if (!Object.prototype.hasOwnProperty.call(o, p)) return undefined;
      cur = o[p];
    }
  }
  return cur;
}

/** A value as text: strings as they are, numbers and booleans plainly, null as "null", objects as JSON. Undefined stays undefined. */
export function asText(v: unknown): string | undefined {
  if (v === undefined) return undefined;
  if (typeof v === "string") return v;
  if (v === null) return "null";
  if (typeof v === "number" || typeof v === "boolean") return String(v);
  try {
    return JSON.stringify(v);
  } catch {
    return String(v);
  }
}

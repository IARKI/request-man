import type { KeyValue } from "./types";

export function splitUrl(url: string): { base: string; query: string | null; hash: string } {
  const h = url.indexOf("#");
  const hash = h >= 0 ? url.slice(h) : "";
  const rest = h >= 0 ? url.slice(0, h) : url;
  const q = rest.indexOf("?");
  return q >= 0 ? { base: rest.slice(0, q), query: rest.slice(q + 1), hash } : { base: rest, query: null, hash };
}

/** Percent-encode, but leave {{variables}} alone so they stay readable and resolvable. */
export function encodePart(s: string): string {
  return s
    .split(/(\{\{[^}]*\}\})/)
    .map((part, i) => (i % 2 === 1 ? part : encodeURIComponent(part)))
    .join("");
}

const decode = (s: string) => {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
};

export function parseQuery(query: string | null): { key: string; value: string }[] {
  if (!query) return [];
  return query
    .split("&")
    .filter((seg) => seg !== "")
    .map((seg) => {
      const i = seg.indexOf("=");
      return i >= 0 ? { key: decode(seg.slice(0, i)), value: decode(seg.slice(i + 1)) } : { key: decode(seg), value: "" };
    });
}

const live = (p: KeyValue) => p.enabled && p.key.trim() !== "";

export function serializeParams(params: KeyValue[]): string {
  return params
    .filter(live)
    .map((p) => `${encodePart(p.key)}=${encodePart(p.value)}`)
    .join("&");
}

/** The URL with its query string rebuilt from the enabled params. */
export function urlWithParams(url: string, params: KeyValue[]): string {
  const { base, hash } = splitUrl(url);
  const q = serializeParams(params);
  return base + (q ? `?${q}` : "") + hash;
}

const row = (key: string, value: string, id?: string): KeyValue => ({ id: id ?? crypto.randomUUID(), key, value, enabled: true });

/**
 * Update the params table after the URL text changed. Disabled rows stay where they are; the
 * enabled rows are replaced, in order, by what the URL's query now says.
 */
export function paramsFromUrl(url: string, current: KeyValue[]): KeyValue[] {
  const parsed = parseQuery(splitUrl(url).query);
  const out: KeyValue[] = [];
  let next = 0;
  for (const p of current) {
    if (!p.enabled) {
      out.push(p);
    } else if (next < parsed.length) {
      out.push({ ...p, key: parsed[next].key, value: parsed[next].value });
      next++;
    }
    // surplus enabled rows disappear: the URL no longer has them
  }
  for (; next < parsed.length; next++) out.push(row(parsed[next].key, parsed[next].value));
  return out;
}

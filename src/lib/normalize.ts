import { parseQuery, splitUrl, urlWithParams } from "./urlParams";
import type { KeyValue, Auth, Body, Folder, RequestItem } from "./types";

/** Bring a request saved by an older version up to the current shape. */
export function normalizeRequest(r: RequestItem): RequestItem {
  const body = (r.body ?? {}) as Partial<Body>;
  const fixedBody: Body = { type: body.type ?? "none", content: body.content ?? "", fields: Array.isArray(body.fields) ? body.fields : [] };
  const auth = (r.auth ?? { type: "none" }) as Auth;
  const params = r.params ?? [];
  return { ...r, params, headers: r.headers ?? [], body: fixedBody, auth, ...migrateParams(r.url ?? "", params) };
}

/**
 * Older versions kept params separate from the URL and appended them when sending. Now the enabled
 * params live in the URL, so fold any that are not there yet into it. Safe to run repeatedly.
 */
export function migrateParams(url: string, params: KeyValue[]): { url: string } {
  const enabled = params.filter((p) => p.enabled && p.key.trim());
  const inUrl = parseQuery(splitUrl(url).query);
  const same = inUrl.length === enabled.length && inUrl.every((q, i) => q.key === enabled[i].key && q.value === enabled[i].value);
  if (same) return { url };
  const merged = [...inUrl.map((q) => ({ id: "", key: q.key, value: q.value, enabled: true })), ...enabled];
  return { url: urlWithParams(url, merged) };
}

export function normalizeFolders(cols: Folder[]): Folder[] {
  return cols.map((f) => ({ ...f, requests: (f.requests ?? []).map(normalizeRequest), folders: normalizeFolders(f.folders ?? []) }));
}

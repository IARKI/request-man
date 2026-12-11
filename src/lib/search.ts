import type { Folder, HistoryEntry, RequestItem } from "./types";

const norm = (s: string) => s.trim().toLowerCase();

export const requestMatches = (r: RequestItem, q: string) => [r.name, r.url, r.method].some((t) => t.toLowerCase().includes(q));

/** Keeps requests that match and the folders leading to them; a folder whose own name matches is kept whole. */
export function filterFolders(folders: Folder[], query: string): Folder[] {
  const q = norm(query);
  if (!q) return folders;
  const walk = (f: Folder): Folder | null => {
    if (f.name.toLowerCase().includes(q)) return f;
    const sub = f.folders.map(walk).filter((x): x is Folder => x !== null);
    const reqs = f.requests.filter((r) => requestMatches(r, q));
    return sub.length || reqs.length ? { ...f, folders: sub, requests: reqs } : null;
  };
  return folders.map(walk).filter((x): x is Folder => x !== null);
}

export function filterHistory(entries: HistoryEntry[], query: string): HistoryEntry[] {
  const q = norm(query);
  if (!q) return entries;
  return entries.filter((e) => requestMatches(e.request, q) || e.url.toLowerCase().includes(q) || e.environments.some((n) => n.toLowerCase().includes(q)) || String(e.status ?? "").includes(q));
}
